"""
Metrics storage - in-memory ring buffer for recent metrics history
"""
from collections import deque
from typing import List, Optional
from datetime import datetime
import threading

from core.models import AggregatedMetrics, ServiceMetrics, InfraMetrics


class MetricsStore:
    """Thread-safe ring buffer for metric history"""

    MAX_SIZE = 500  # ~40 minutes at 5s interval

    def __init__(self):
        self._lock = threading.Lock()
        self._history: deque[AggregatedMetrics] = deque(maxlen=self.MAX_SIZE)

    def push(self, metrics: AggregatedMetrics):
        with self._lock:
            self._history.append(metrics)

    def get_recent(self, n: int = 60) -> List[AggregatedMetrics]:
        with self._lock:
            items = list(self._history)
            return items[-n:] if len(items) >= n else items

    def get_feature_matrix(self) -> List[List[float]]:
        """Extract feature vectors for anomaly detection"""
        recent = self.get_recent(100)
        rows = []
        for m in recent:
            # Aggregate service metrics
            avg_latency = sum(s.latency_p50_ms for s in m.services) / max(len(m.services), 1)
            avg_error = sum(s.error_rate for s in m.services) / max(len(m.services), 1)
            avg_volume = sum(s.request_volume for s in m.services) / max(len(m.services), 1)
            avg_hall = sum(l.hallucination_score for l in m.llm) / max(len(m.llm), 1)
            avg_llm_latency = sum(l.prompt_latency_ms for l in m.llm) / max(len(m.llm), 1)
            total_tokens = sum(l.token_input + l.token_output for l in m.llm)

            rows.append([
                m.infra.cpu_percent,
                m.infra.memory_percent,
                avg_latency,
                avg_error * 100,  # scale to 0-100
                avg_volume,
                avg_hall * 100,
                avg_llm_latency,
                total_tokens / 100,  # normalize
                m.infra.pod_restarts,
            ])
        return rows

    def get_latest(self) -> Optional[AggregatedMetrics]:
        with self._lock:
            return self._history[-1] if self._history else None

    def get_service_history(self, service: str, n: int = 60) -> List[ServiceMetrics]:
        recent = self.get_recent(n)
        result = []
        for m in recent:
            for s in m.services:
                if s.service == service:
                    result.append(s)
        return result

    def get_infra_history(self, n: int = 60) -> List[InfraMetrics]:
        return [m.infra for m in self.get_recent(n)]

    @property
    def size(self) -> int:
        return len(self._history)


# Singleton
metrics_store = MetricsStore()
