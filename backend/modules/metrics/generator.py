"""
Sentinel Ops - Synthetic Metrics Generator
Produces realistic-looking metrics simulating a live AI infrastructure
"""
import asyncio
import random
import math
import time
from datetime import datetime
from typing import Optional
import structlog

from core.models import (
    InfraMetrics, LLMMetrics, ServiceMetrics, AggregatedMetrics, PlatformEvent, SeverityLevel
)

logger = structlog.get_logger(__name__)


class SyntheticMetricsGenerator:
    """
    Generates realistic synthetic metrics that simulate:
    - Normal operation patterns (with diurnal variation)
    - Anomaly injection (latency spikes, memory leaks, error bursts)
    - LLM-specific metrics (token usage, hallucination probability)
    """

    SERVICES = ["llm-inference", "retrieval-pipeline", "embedding-service", "api-gateway", "vector-store"]

    def __init__(self):
        self._t = 0  # time tick
        self._anomaly_active = False
        self._anomaly_service: Optional[str] = None
        self._anomaly_type: Optional[str] = None
        self._anomaly_countdown = 0
        self._base_cpu = 35.0
        self._memory_leak_factor = 0.0
        self._event_callbacks = []

    def register_event_callback(self, callback):
        self._event_callbacks.append(callback)

    async def _emit_event(self, event: PlatformEvent):
        for cb in self._event_callbacks:
            try:
                await cb(event)
            except Exception as e:
                logger.error("event_callback_failed", error=str(e))

    def inject_anomaly(self, service: str, anomaly_type: str = "latency_spike"):
        """Manually inject an anomaly for demo purposes"""
        self._anomaly_active = True
        self._anomaly_service = service
        self._anomaly_type = anomaly_type
        self._anomaly_countdown = 12  # ~60s at 5s interval
        logger.info("anomaly_injected", service=service, type=anomaly_type)

    def _diurnal_factor(self) -> float:
        """Simulate time-of-day load variation"""
        hour = (self._t * 5 / 3600) % 24  # map ticks to hours
        return 0.6 + 0.4 * math.sin(math.pi * hour / 12)

    def _noise(self, scale: float = 1.0) -> float:
        return random.gauss(0, scale)

    def generate_infra_metrics(self) -> InfraMetrics:
        df = self._diurnal_factor()
        cpu = self._base_cpu * df + self._noise(3)

        # Memory leak simulation
        if self._anomaly_type == "memory_leak" and self._anomaly_active:
            self._memory_leak_factor = min(self._memory_leak_factor + 2.5, 45)
        else:
            self._memory_leak_factor = max(self._memory_leak_factor - 0.5, 0)

        memory = 42 * df + self._memory_leak_factor + self._noise(2)

        return InfraMetrics(
            cpu_percent=max(0, min(99, cpu)),
            memory_percent=max(0, min(99, memory)),
            memory_used_gb=max(0, memory * 0.32),  # 32GB total
            disk_percent=max(0, min(99, 58 + self._noise(1))),
            network_in_mb=max(0, 120 * df + self._noise(20)),
            network_out_mb=max(0, 85 * df + self._noise(15)),
            pod_restarts=random.choices([0, 1, 2, 3], weights=[85, 10, 4, 1])[0],
            active_pods=random.randint(8, 14),
        )

    def generate_llm_metrics(self) -> list[LLMMetrics]:
        results = []
        llm_services = ["llm-inference", "embedding-service"]

        for svc in llm_services:
            # Hallucination spike during anomaly
            hall_base = 0.08 if svc == "llm-inference" else 0.02
            if self._anomaly_active and self._anomaly_service == svc:
                hall_base *= 4.5

            latency_base = 320 if svc == "llm-inference" else 45
            if self._anomaly_active and self._anomaly_type == "latency_spike":
                latency_base *= random.uniform(4, 8)

            tokens_in = random.randint(200, 800)
            tokens_out = random.randint(100, 400)

            results.append(LLMMetrics(
                service=svc,
                prompt_latency_ms=max(10, latency_base + self._noise(latency_base * 0.15)),
                token_input=tokens_in,
                token_output=tokens_out,
                token_cost_usd=(tokens_in + tokens_out) * 0.0000015,
                hallucination_score=max(0, min(1, hall_base + abs(self._noise(0.02)))),
                retrieval_relevance=max(0, min(1, 0.82 + self._noise(0.05))),
                context_size=random.randint(2048, 8192),
                failed_completions=random.choices([0, 1], weights=[96, 4])[0],
                prompt_fingerprint=self._generate_fingerprint(),
            ))

        return results

    def generate_service_metrics(self) -> list[ServiceMetrics]:
        results = []
        df = self._diurnal_factor()

        for svc in self.SERVICES:
            is_anomalous = self._anomaly_active and self._anomaly_service == svc
            base_latency = {"llm-inference": 280, "retrieval-pipeline": 95, "embedding-service": 42,
                           "api-gateway": 18, "vector-store": 12}.get(svc, 50)

            if is_anomalous and self._anomaly_type == "latency_spike":
                base_latency *= random.uniform(5, 12)
                error_rate = random.uniform(0.15, 0.45)
            elif is_anomalous and self._anomaly_type == "error_burst":
                error_rate = random.uniform(0.3, 0.6)
            else:
                error_rate = max(0, 0.015 + self._noise(0.01))

            gpu_util = None
            gpu_mem = None
            if svc == "llm-inference":
                gpu_util = max(0, min(99, 65 * df + (30 if is_anomalous else 0) + self._noise(8)))
                gpu_mem = max(0, min(99, 55 * df + (25 if is_anomalous else 0) + self._noise(5)))

            p50 = base_latency + self._noise(base_latency * 0.1)
            p95 = p50 * random.uniform(1.8, 2.5)
            p99 = p95 * random.uniform(1.3, 1.8)

            results.append(ServiceMetrics(
                service=svc,
                latency_p50_ms=max(1, p50),
                latency_p95_ms=max(1, p95),
                latency_p99_ms=max(1, p99),
                error_rate=max(0, min(1, error_rate)),
                request_volume=int(max(0, 450 * df + self._noise(50))),
                gpu_utilization=gpu_util,
                gpu_memory_percent=gpu_mem,
            ))

        return results

    def _generate_fingerprint(self) -> str:
        """Generate a synthetic prompt fingerprint"""
        templates = [
            "rag_query_v2", "summarization_v1", "classification_v3",
            "chat_completion_v1", "extraction_v2", "rerank_v1"
        ]
        return random.choice(templates)

    def generate_snapshot(self) -> AggregatedMetrics:
        self._t += 1

        # Randomly trigger anomalies (3% chance per tick if none active)
        if not self._anomaly_active and random.random() < 0.03:
            svc = random.choice(self.SERVICES)
            atype = random.choice(["latency_spike", "memory_leak", "error_burst", "gpu_saturation"])
            self.inject_anomaly(svc, atype)

        # Count down active anomaly
        if self._anomaly_active:
            self._anomaly_countdown -= 1
            if self._anomaly_countdown <= 0:
                self._anomaly_active = False
                self._anomaly_type = None
                self._anomaly_service = None

        return AggregatedMetrics(
            infra=self.generate_infra_metrics(),
            llm=self.generate_llm_metrics(),
            services=self.generate_service_metrics(),
        )

    def get_anomaly_state(self) -> dict:
        return {
            "active": self._anomaly_active,
            "service": self._anomaly_service,
            "type": self._anomaly_type,
            "countdown": self._anomaly_countdown,
        }


# Singleton
metrics_generator = SyntheticMetricsGenerator()
