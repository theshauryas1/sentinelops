"""
Anomaly Detection Engine using Isolation Forest
Detects anomalies in infrastructure and LLM metrics
"""
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
from typing import List, Optional, Tuple
import structlog
from datetime import datetime
import threading

from core.models import AnomalyScore, SeverityLevel, AggregatedMetrics

logger = structlog.get_logger(__name__)

FEATURE_NAMES = [
    "cpu_percent",
    "memory_percent",
    "avg_latency_ms",
    "error_rate_pct",
    "request_volume",
    "hallucination_score_pct",
    "llm_latency_ms",
    "token_volume",
    "pod_restarts",
]


def _severity_from_score(score: float) -> SeverityLevel:
    """Map anomaly score (0-1) to severity level"""
    if score >= 0.85:
        return SeverityLevel.CRITICAL
    elif score >= 0.70:
        return SeverityLevel.HIGH
    elif score >= 0.55:
        return SeverityLevel.MEDIUM
    else:
        return SeverityLevel.LOW


class AnomalyDetector:
    """
    Isolation Forest-based anomaly detector.
    Retrains periodically on a rolling window of metrics.
    """

    RETRAIN_THRESHOLD = 50   # retrain after N new samples
    MIN_SAMPLES = 30         # minimum samples before detection

    def __init__(self, contamination: float = 0.05):
        self.contamination = contamination
        self._model: Optional[IsolationForest] = None
        self._scaler = StandardScaler()
        self._lock = threading.Lock()
        self._samples_since_train = 0
        self._is_trained = False
        self._training_data: List[List[float]] = []

    def _train(self, X: np.ndarray):
        """Fit the Isolation Forest model"""
        self._scaler.fit(X)
        X_scaled = self._scaler.transform(X)
        self._model = IsolationForest(
            contamination=self.contamination,
            n_estimators=100,
            random_state=42,
            n_jobs=-1,
        )
        self._model.fit(X_scaled)
        self._is_trained = True
        self._samples_since_train = 0
        logger.info("anomaly_model_trained", samples=len(X))

    def update(self, feature_matrix: List[List[float]]):
        """Update the model with new training data"""
        if not feature_matrix:
            return

        self._training_data = feature_matrix  # replace with latest window
        self._samples_since_train += len(feature_matrix)

        if (len(feature_matrix) >= self.MIN_SAMPLES and
                (not self._is_trained or self._samples_since_train >= self.RETRAIN_THRESHOLD)):
            with self._lock:
                X = np.array(feature_matrix)
                self._train(X)

    def score(self, features: List[float]) -> Tuple[float, bool]:
        """
        Score a single feature vector.
        Returns (anomaly_score 0-1, is_anomaly bool)
        """
        if not self._is_trained:
            return 0.0, False

        with self._lock:
            X = np.array([features])
            X_scaled = self._scaler.transform(X)

            # decision_function returns negative scores for anomalies
            raw_score = self._model.decision_function(X_scaled)[0]
            prediction = self._model.predict(X_scaled)[0]  # -1 = anomaly, 1 = normal

            # Normalize to 0-1 where 1 = most anomalous
            # Raw scores are typically in [-0.5, 0.5], we want to flip and normalize
            anomaly_score = max(0.0, min(1.0, (0.3 - raw_score) / 0.6))
            is_anomaly = prediction == -1

        return anomaly_score, is_anomaly

    def compute_feature_contributions(
        self, features: List[float], baseline: Optional[List[float]] = None
    ) -> dict:
        """
        Approximate which features contributed most to the anomaly score
        by perturbing each feature individually.
        """
        if not self._is_trained or baseline is None:
            return {}

        contributions = {}
        base_score, _ = self.score(features)

        for i, name in enumerate(FEATURE_NAMES):
            perturbed = features.copy()
            perturbed[i] = baseline[i]  # reset to baseline
            perturbed_score, _ = self.score(perturbed)
            contributions[name] = round(base_score - perturbed_score, 4)

        # Normalize contributions
        total = sum(abs(v) for v in contributions.values()) or 1
        return {k: round(v / total, 3) for k, v in contributions.items()}

    def analyze(self, metrics: AggregatedMetrics) -> List[AnomalyScore]:
        """
        Analyze a full metrics snapshot and return anomaly scores per service.
        """
        results = []

        for svc_metric in metrics.services:
            svc = svc_metric.service

            # Find matching LLM metrics if available
            llm_m = next((l for l in metrics.llm if l.service == svc), None)

            features = [
                metrics.infra.cpu_percent,
                metrics.infra.memory_percent,
                svc_metric.latency_p50_ms,
                svc_metric.error_rate * 100,
                svc_metric.request_volume,
                (llm_m.hallucination_score * 100) if llm_m else 0,
                (llm_m.prompt_latency_ms) if llm_m else 0,
                ((llm_m.token_input + llm_m.token_output) / 100) if llm_m else 0,
                metrics.infra.pod_restarts,
            ]

            score, is_anomaly = self.score(features)
            severity = _severity_from_score(score)

            affected = []
            if svc_metric.latency_p50_ms > 1000:
                affected.append("high_latency")
            if svc_metric.error_rate > 0.1:
                affected.append("high_error_rate")
            if metrics.infra.cpu_percent > 80:
                affected.append("cpu_saturation")
            if metrics.infra.memory_percent > 80:
                affected.append("memory_pressure")
            if llm_m and llm_m.hallucination_score > 0.3:
                affected.append("hallucination_spike")

            results.append(AnomalyScore(
                service=svc,
                anomaly_score=round(score, 4),
                severity=severity,
                affected_features=affected,
                feature_contributions={
                    FEATURE_NAMES[i]: round(abs(features[i]) / (sum(abs(f) for f in features) or 1), 3)
                    for i in range(len(FEATURE_NAMES))
                },
                is_anomaly=is_anomaly,
            ))

        return results


# Singleton
anomaly_detector = AnomalyDetector()
