"""
LLM Analyzer — NVIDIA NIM (primary) → rule-based fallback.

Free-tier NIM models (set NVIDIA_API_KEY and choose below):
  meta/llama-3.1-8b-instruct         fast, great all-rounder
  meta/llama-3.1-70b-instruct        most capable Llama3
  meta/llama-3.3-70b-instruct        latest Llama3.3
  mistralai/mixtral-8x7b-instruct-v0.1  mixture-of-experts
  mistralai/mistral-7b-instruct-v0.3    lightweight Mistral
  nvidia/llama3-chatqa-1.5-8b        optimised for Q&A/SRE
  google/gemma-2-9b-it               Google Gemma 2
  microsoft/phi-3-mini-128k-instruct  ultra-light 128k context
  microsoft/phi-3-medium-128k-instruct  balanced Phi-3
  qwen/qwen2-7b-instruct             Qwen2 multilingual
"""
import asyncio
import json
import structlog
from typing import List

from core.models import Incident, AnomalyScore, AggregatedMetrics, RemediationAction

logger = structlog.get_logger(__name__)

# ── 5 curated models, one per tier — verified working 2026-05-21 ─────────────
NIM_MODELS: dict = {
    "meta/llama-3.2-3b-instruct": {
        "label": "Llama 3.2 3B",
        "tier": "⚡ Ultra Fast",
        "size": "3B", "speed": "very fast",
        "recommended_for": "Real-time alerts & quick triage",
        "description": "Smallest capable model. Near-instant responses. Use when speed is critical.",
        "recommended": False,
    },
    "meta/llama-3.1-8b-instruct": {
        "label": "Llama 3.1 8B",
        "tier": "⚡ Fast",
        "size": "8B", "speed": "fast",
        "recommended_for": "Daily default — fast & reliable",
        "description": "Best everyday model. Low latency with solid reasoning for routine incidents.",
        "recommended": False,
    },
    "meta/llama-4-maverick-17b-128e-instruct": {
        "label": "Llama 4 Maverick 17B",
        "tier": "⚖️ Balanced",
        "size": "17B MoE", "speed": "fast",
        "recommended_for": "Best balance of speed + accuracy",
        "description": "Newest Llama 4 MoE. Punches above its weight — fast inference, 70B-level reasoning.",
        "recommended": True,   # ← default pick
    },
    "meta/llama-3.3-70b-instruct": {
        "label": "Llama 3.3 70B",
        "tier": "🎯 Accurate",
        "size": "70B", "speed": "medium",
        "recommended_for": "Deep root-cause & remediation JSON",
        "description": "Best-in-class instruction following. Highest quality JSON output for remediation actions.",
        "recommended": False,
    },
    "mistralai/mistral-large-3-675b-instruct-2512": {
        "label": "Mistral Large 3 675B",
        "tier": "💎 Maximum",
        "size": "675B", "speed": "slow",
        "recommended_for": "Critical P0 incidents — deepest analysis",
        "description": "Largest available model. Use for complex multi-service cascades where accuracy beats speed.",
        "recommended": False,
    },
}

# Default model — 3B for minimum latency on real-time SRE triage
DEFAULT_NIM_MODEL = "meta/llama-3.2-3b-instruct"


SYSTEM_PROMPT = (
    "You are Sentinel, an expert AI Site Reliability Engineer specializing in ML "
    "infrastructure and LLMOps. Analyze anomalies with precision. Be concise, "
    "technical, and actionable. Return JSON when asked."
)



class LLMAnalyzer:
    """NVIDIA NIM-powered incident analyzer with rule-based fallback."""

    def __init__(self):
        self._client = None          # openai.AsyncOpenAI
        self._model: str = ""
        self._initialized: bool = False
        self._prompt_fingerprints: dict = {}

    # ──────────────────────────────────────────────────── init ──────────────────
    async def initialize(
        self,
        api_key: str = "",
        base_url: str = "https://integrate.api.nvidia.com/v1",
        model: str = DEFAULT_NIM_MODEL,
    ):
        if not api_key:
            logger.warning("nim_no_key", msg="NVIDIA_API_KEY not set — using rule-based analysis")
            return
        try:
            from openai import AsyncOpenAI
            self._client = AsyncOpenAI(api_key=api_key, base_url=base_url)
            # Lightweight ping to verify connectivity
            resp = await self._client.chat.completions.create(
                model=model,
                messages=[{"role": "user", "content": "ping"}],
                max_tokens=4,
            )
            _ = resp.choices[0].message.content
            self._model = model
            self._initialized = True
            logger.info("nim_initialized", model=model)
        except ImportError:
            logger.error("openai_missing", hint="pip install openai")
        except Exception as e:
            logger.error("nim_init_failed", error=str(e))

    # ─────────────────────────────────────────────── public API ─────────────────
    async def analyze_incident(
        self,
        incident: Incident,
        anomaly: AnomalyScore,
        metrics: AggregatedMetrics,
        similar_incidents: List[dict] = [],
    ) -> str:
        ctx = self._build_context(incident, anomaly, metrics, similar_incidents)
        if self._initialized:
            return await self._nim_analyze(ctx)
        return self._rule_based_analyze(incident, anomaly, metrics)

    async def generate_remediation(
        self, incident: Incident, anomaly: AnomalyScore, metrics: AggregatedMetrics
    ) -> List[RemediationAction]:
        if self._initialized:
            return await self._nim_remediation(incident, anomaly, metrics)
        return self._rule_based_remediation(incident, anomaly, metrics)

    # ─────────────────────────────────────────────────── NIM calls ──────────────
    async def _nim_chat(self, user: str, max_tokens: int = 200) -> str:
        resp = await self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user",   "content": user},
            ],
            temperature=0,        # deterministic = faster, no sampling overhead
            max_tokens=max_tokens,
        )
        return resp.choices[0].message.content or ""

    async def _nim_analyze(self, context: str) -> str:
        prompt = (
            f"Analyze this incident and give root cause (2 sentences), "
            f"impact, and key correlations. Be direct and technical.\n\n{context}"
        )
        try:
            return await self._nim_chat(prompt, max_tokens=180)
        except Exception as e:
            logger.error("nim_analyze_failed", error=str(e))
            return f"NIM analysis unavailable: {e}"

    async def _nim_remediation(
        self, incident: Incident, anomaly: AnomalyScore, metrics: AggregatedMetrics
    ) -> List[RemediationAction]:
        context = self._build_context(incident, anomaly, metrics, [])
        prompt = (
            f"Generate 3 remediation actions for this incident. "
            f"Return ONLY a JSON array, no markdown.\n\n{context}\n\n"
            f'[{{"action":"name","description":"what/why","risk_level":"low|medium|high",'
            f'"estimated_impact":"outcome","command":"kubectl cmd or null","executable":false}}]'
        )
        try:
            text = await self._nim_chat(prompt, max_tokens=250)
            text = text.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
            return [RemediationAction(**a) for a in json.loads(text)]
        except Exception as e:
            logger.error("nim_remediation_failed", error=str(e))
            return self._rule_based_remediation(incident, anomaly, metrics)

    # ────────────────────────────────────────────── context builder ──────────────
    def _build_context(
        self,
        incident: Incident,
        anomaly: AnomalyScore,
        metrics: AggregatedMetrics,
        similar: List[dict],
    ) -> str:
        svc = next((s for s in metrics.services if s.service == anomaly.service), None)
        llm = next((l for l in metrics.llm if l.service == anomaly.service), None)

        ctx = f"""## Incident: {incident.title}
Service: {incident.service} | Severity: {incident.severity.value} | Score: {anomaly.anomaly_score:.3f}
Affected: {', '.join(anomaly.affected_features)}

## Infrastructure
CPU: {metrics.infra.cpu_percent:.1f}% | Memory: {metrics.infra.memory_percent:.1f}% | Pod restarts: {metrics.infra.pod_restarts}
"""
        if svc:
            ctx += f"""## Service ({svc.service})
Latency P50/P95/P99: {svc.latency_p50_ms:.0f}ms / {svc.latency_p95_ms:.0f}ms / {svc.latency_p99_ms:.0f}ms
Error rate: {svc.error_rate*100:.2f}% | Volume: {svc.request_volume}/min
"""
            if svc.gpu_utilization is not None:
                ctx += f"GPU: {svc.gpu_utilization:.1f}% util, {svc.gpu_memory_percent:.1f}% mem\n"
        if llm:
            ctx += f"""## LLM Metrics
Prompt latency: {llm.prompt_latency_ms:.0f}ms | Hallucination: {llm.hallucination_score:.3f}
Retrieval relevance: {llm.retrieval_relevance:.3f} | Tokens: {llm.token_input}/{llm.token_output} | Failed: {llm.failed_completions}
"""
        if similar:
            ctx += "\n## Similar Past Incidents\n"
            for s in similar[:3]:
                ctx += f"- {s.get('title', '?')}: {s.get('resolution', 'N/A')}\n"
        return ctx

    # ──────────────────────────────────────────── rule-based fallbacks ───────────
    def _rule_based_analyze(
        self, incident: Incident, anomaly: AnomalyScore, metrics: AggregatedMetrics
    ) -> str:
        f = anomaly.affected_features
        if "high_latency" in f and "hallucination_spike" in f:
            msg = ("**Root Cause:** Degraded retrieval pipeline — LLM operating without proper context, "
                   "causing simultaneous latency increase and hallucination elevation. "
                   "Likely vector store or embedding service issue.")
        elif "high_latency" in f:
            svc = next((s for s in metrics.services if s.service == anomaly.service), None)
            if svc and svc.gpu_utilization and svc.gpu_utilization > 85:
                msg = (f"**Root Cause:** GPU saturation ({svc.gpu_utilization:.0f}%) causing inference queue "
                       f"buildup. P99 at {svc.latency_p99_ms:.0f}ms. Scale horizontally or enable batching.")
            else:
                msg = (f"**Root Cause:** Latency spike in {anomaly.service}. "
                       "Possible cold start, upstream timeout, or token budget overflow.")
        elif "memory_pressure" in f:
            msg = (f"**Root Cause:** Memory at {metrics.infra.memory_percent:.1f}%. "
                   "Likely KV cache accumulation or context window overflow in long-running workers.")
        elif "high_error_rate" in f:
            msg = ("**Root Cause:** Elevated error rate — downstream service failures, "
                   "token limit violations, or API quota exhaustion.")
        elif "hallucination_spike" in f:
            msg = ("**Root Cause:** Hallucination above threshold. "
                   "Possible retrieval relevance degradation or out-of-distribution prompts.")
        else:
            msg = (f"**Root Cause:** Multi-dimensional anomaly in {anomaly.service} "
                   f"(score: {anomaly.anomaly_score:.3f}). "
                   "Set NVIDIA_API_KEY in .env for LLM-powered root cause analysis.")

        return (msg + f"\n\n**System:** CPU {metrics.infra.cpu_percent:.1f}%, "
                f"Memory {metrics.infra.memory_percent:.1f}%, Restarts: {metrics.infra.pod_restarts}")

    def _rule_based_remediation(
        self, incident: Incident, anomaly: AnomalyScore, metrics: AggregatedMetrics
    ) -> List[RemediationAction]:
        f = anomaly.affected_features
        actions = []
        if "high_latency" in f:
            actions += [
                RemediationAction(action="Scale Inference Replicas",
                    description="Increase replicas to distribute load",
                    risk_level="low", estimated_impact="Reduce P95 latency 40-60% in ~90s",
                    command=f"kubectl scale deployment {anomaly.service} --replicas=4", executable=False),
                RemediationAction(action="Enable Request Queuing",
                    description="Adaptive queuing to prevent cascade failures",
                    risk_level="low", estimated_impact="Stabilizes error rate",
                    command=None, executable=False),
            ]
        if "memory_pressure" in f:
            actions.append(RemediationAction(action="Evict LLM Cache",
                description="Clear KV cache, restart inference workers",
                risk_level="medium", estimated_impact="Immediate memory drop (~30s interruption)",
                command=f"kubectl rollout restart deployment/{anomaly.service}", executable=False))
        if "hallucination_spike" in f:
            actions.append(RemediationAction(action="Enable Retrieval Fallback",
                description="Route to backup retrieval pipeline",
                risk_level="low", estimated_impact="Reduces hallucination in 2-3 min",
                command=None, executable=False))
        if "high_error_rate" in f:
            actions.append(RemediationAction(action="Activate Circuit Breaker",
                description="Stop error cascade, return 503 instead of timeout",
                risk_level="medium", estimated_impact="Stops cascade propagation",
                command=None, executable=False))
        actions.append(RemediationAction(action="Capture Diagnostic Snapshot",
            description="Collect heap profiles and request traces",
            risk_level="low", estimated_impact="Forensic data for post-incident review",
            command=f"kubectl exec -it $(kubectl get pod -l app={anomaly.service} -o jsonpath='{{{{.items[0].metadata.name}}}}') -- kill -USR1 1",
            executable=False))
        return actions[:5]

    # ─────────────────────────────────────────── fingerprint tracking ────────────
    def track_prompt_fingerprint(self, fingerprint: str, latency: float, hallucination: float):
        s = self._prompt_fingerprints.setdefault(
            fingerprint, {"count": 0, "total_latency": 0.0, "total_hallucination": 0.0}
        )
        s["count"] += 1
        s["total_latency"] += latency
        s["total_hallucination"] += hallucination

    def get_fingerprint_report(self) -> List[dict]:
        return sorted(
            [{"fingerprint": fp, "call_count": s["count"],
              "avg_latency_ms": round(s["total_latency"] / s["count"], 2),
              "avg_hallucination": round(s["total_hallucination"] / s["count"], 4)}
             for fp, s in self._prompt_fingerprints.items() if s["count"] > 0],
            key=lambda x: x["avg_hallucination"], reverse=True,
        )

    async def switch_model(self, model_id: str) -> dict:
        """Hot-swap the active NIM model without restarting."""
        if model_id not in NIM_MODELS:
            return {"success": False, "error": f"Unknown model: {model_id}"}
        if not self._initialized:
            return {"success": False, "error": "NIM client not initialised (missing API key)"}
        try:
            # Quick smoke test
            resp = await self._client.chat.completions.create(
                model=model_id,
                messages=[{"role": "user", "content": "ping"}],
                max_tokens=4,
            )
            _ = resp.choices[0].message.content
            old = self._model
            self._model = model_id
            logger.info("nim_model_switched", from_model=old, to_model=model_id)
            return {"success": True, "previous": old, "active": model_id}
        except Exception as e:
            logger.error("nim_model_switch_failed", model=model_id, error=str(e))
            return {"success": False, "error": str(e)}

    @property
    def provider_info(self) -> dict:
        model_meta = NIM_MODELS.get(self._model, {})
        return {
            "provider": "nvidia_nim" if self._initialized else "rule-based",
            "model": self._model,
            "label": model_meta.get("label", self._model),
            "tier": model_meta.get("tier", "—"),
            "speed": model_meta.get("speed", "—"),
            "size": model_meta.get("size", "—"),
            "recommended_for": model_meta.get("recommended_for", ""),
            "recommended": model_meta.get("recommended", False),
            "initialized": self._initialized,
        }


# Singleton
llm_analyzer = LLMAnalyzer()
