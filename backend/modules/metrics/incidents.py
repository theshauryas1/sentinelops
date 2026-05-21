"""
Incident Store - manages active and historical incidents
"""
import uuid
from typing import List, Optional, Dict
from datetime import datetime
import threading

from core.models import Incident, IncidentStatus, SeverityLevel, AnomalyScore, AggregatedMetrics


class IncidentStore:
    """
    In-memory incident store with persistence helpers.
    In production, this would back to PostgreSQL.
    """

    def __init__(self):
        self._lock = threading.Lock()
        self._incidents: Dict[str, Incident] = {}
        self._active_per_service: Dict[str, str] = {}  # service -> active incident_id
        self._daily_counts = {"created": 0, "resolved": 0}

    def create_from_anomaly(
        self,
        anomaly: AnomalyScore,
        metrics: AggregatedMetrics,
    ) -> Optional[Incident]:
        """Create incident from anomaly score if no active incident for service"""
        with self._lock:
            # Don't duplicate active incidents per service
            if anomaly.service in self._active_per_service:
                return None

            title = self._generate_title(anomaly, metrics)
            description = self._generate_description(anomaly, metrics)

            incident = Incident(
                title=title,
                description=description,
                severity=anomaly.severity,
                service=anomaly.service,
                anomaly_score=anomaly.anomaly_score,
                affected_metrics={
                    "features": anomaly.affected_features,
                    "contributions": anomaly.feature_contributions,
                },
                tags=anomaly.affected_features,
            )

            self._incidents[incident.id] = incident
            self._active_per_service[anomaly.service] = incident.id
            self._daily_counts["created"] += 1

            return incident

    def _generate_title(self, anomaly: AnomalyScore, metrics: AggregatedMetrics) -> str:
        features = anomaly.affected_features
        if "high_latency" in features:
            return f"Latency Spike Detected — {anomaly.service}"
        elif "hallucination_spike" in features:
            return f"LLM Hallucination Rate Elevated — {anomaly.service}"
        elif "memory_pressure" in features:
            return f"Memory Pressure Alert — {anomaly.service}"
        elif "cpu_saturation" in features:
            return f"CPU Saturation — {anomaly.service}"
        elif "high_error_rate" in features:
            return f"Error Rate Surge — {anomaly.service}"
        else:
            return f"Anomaly Detected — {anomaly.service} (score: {anomaly.anomaly_score:.2f})"

    def _generate_description(self, anomaly: AnomalyScore, metrics: AggregatedMetrics) -> str:
        svc_m = next((s for s in metrics.services if s.service == anomaly.service), None)
        llm_m = next((l for l in metrics.llm if l.service == anomaly.service), None)

        parts = [f"Anomaly score: {anomaly.anomaly_score:.3f} ({anomaly.severity.value.upper()})"]
        if svc_m:
            parts.append(f"P50 latency: {svc_m.latency_p50_ms:.0f}ms, Error rate: {svc_m.error_rate*100:.1f}%")
        if llm_m:
            parts.append(f"LLM latency: {llm_m.prompt_latency_ms:.0f}ms, Hallucination: {llm_m.hallucination_score:.3f}")
        parts.append(f"Infra: CPU {metrics.infra.cpu_percent:.1f}%, Memory {metrics.infra.memory_percent:.1f}%")

        return " | ".join(parts)

    def update_incident(self, incident_id: str, **kwargs) -> Optional[Incident]:
        with self._lock:
            incident = self._incidents.get(incident_id)
            if not incident:
                return None

            for k, v in kwargs.items():
                if hasattr(incident, k):
                    setattr(incident, k, v)

            # Handle resolution
            if kwargs.get("status") == IncidentStatus.RESOLVED:
                incident.resolved_at = datetime.utcnow()
                self._daily_counts["resolved"] += 1
                # Remove from active
                svc = incident.service
                if self._active_per_service.get(svc) == incident_id:
                    del self._active_per_service[svc]

            return incident

    def get(self, incident_id: str) -> Optional[Incident]:
        return self._incidents.get(incident_id)

    def get_active(self) -> List[Incident]:
        with self._lock:
            return [
                self._incidents[iid]
                for iid in self._active_per_service.values()
                if iid in self._incidents
            ]

    def get_all(self, limit: int = 50) -> List[Incident]:
        with self._lock:
            sorted_incidents = sorted(
                self._incidents.values(),
                key=lambda i: i.timestamp,
                reverse=True,
            )
            return sorted_incidents[:limit]

    def get_daily_stats(self) -> dict:
        return {
            "active": len(self._active_per_service),
            "created_today": self._daily_counts["created"],
            "resolved_today": self._daily_counts["resolved"],
        }


# Singleton
incident_store = IncidentStore()
