"""
API Routes - REST endpoints for the Sentinel Ops dashboard
"""
from fastapi import APIRouter, HTTPException, Query
from typing import List, Optional
import structlog

from core.models import (
    Incident, IncidentUpdate, AnomalyScore, DashboardState, HealthStatus
)
from modules.metrics.store import metrics_store
from modules.metrics.incidents import incident_store
from modules.metrics.generator import metrics_generator
from modules.anomaly.detector import anomaly_detector
from modules.llm.analyzer import llm_analyzer
from modules.rag.memory import incident_memory
from modules.events.bus import event_bus
from modules.events.websocket import ws_manager

logger = structlog.get_logger(__name__)
router = APIRouter()


# ─── Dashboard State ────────────────────────────────────────────────────────

@router.get("/dashboard", response_model=DashboardState)
async def get_dashboard_state():
    """Get current dashboard state including all KPIs"""
    daily = incident_store.get_daily_stats()
    active = incident_store.get_active()
    latest = metrics_store.get_latest()

    scores = []
    if latest:
        scores = anomaly_detector.analyze(latest)

    avg_score = sum(s.anomaly_score for s in scores) / max(len(scores), 1)

    # System health
    if avg_score >= 0.75 or daily["active"] >= 3:
        health = "critical"
    elif avg_score >= 0.50 or daily["active"] >= 1:
        health = "degraded"
    else:
        health = "healthy"

    # LLM stats
    recent = metrics_store.get_recent(720)  # last hour
    total_tokens = sum(
        sum(l.token_input + l.token_output for l in m.llm)
        for m in recent
    )
    total_cost = sum(
        sum(l.token_cost_usd for l in m.llm)
        for m in recent
    )

    # Service status
    services = []
    if latest:
        for svc in latest.services:
            score = next((s for s in scores if s.service == svc.service), None)
            services.append({
                "name": svc.service,
                "latency_p50": round(svc.latency_p50_ms, 1),
                "error_rate": round(svc.error_rate * 100, 2),
                "status": "anomaly" if (score and score.is_anomaly) else "normal",
                "anomaly_score": score.anomaly_score if score else 0,
            })

    return DashboardState(
        active_incidents=daily["active"],
        total_incidents_today=daily["created_today"],
        resolved_incidents_today=daily["resolved_today"],
        avg_anomaly_score=round(avg_score, 4),
        system_health=health,
        total_llm_tokens_today=total_tokens,
        total_llm_cost_today=round(total_cost, 6),
        services=services,
    )


# ─── Metrics ─────────────────────────────────────────────────────────────────

@router.get("/metrics/latest")
async def get_latest_metrics():
    """Get the most recent metrics snapshot"""
    latest = metrics_store.get_latest()
    if not latest:
        raise HTTPException(status_code=503, detail="No metrics available yet")
    return latest.model_dump()


@router.get("/metrics/history")
async def get_metrics_history(n: int = Query(60, ge=1, le=500)):
    """Get metric history for time-series charts"""
    history = metrics_store.get_recent(n)
    return {
        "count": len(history),
        "metrics": [m.model_dump() for m in history],
    }


@router.get("/metrics/infra/history")
async def get_infra_history(n: int = Query(60, ge=1, le=500)):
    """Get infrastructure metrics history"""
    history = metrics_store.get_infra_history(n)
    return {
        "count": len(history),
        "data": [h.model_dump() for h in history],
    }


@router.get("/metrics/service/{service_name}/history")
async def get_service_history(service_name: str, n: int = Query(60, ge=1, le=500)):
    """Get service-specific metrics history"""
    history = metrics_store.get_service_history(service_name, n)
    return {
        "service": service_name,
        "count": len(history),
        "data": [h.model_dump() for h in history],
    }


# ─── Anomaly Detection ───────────────────────────────────────────────────────

@router.get("/anomalies/current")
async def get_current_anomalies():
    """Get current anomaly scores for all services"""
    latest = metrics_store.get_latest()
    if not latest:
        return {"anomalies": [], "model_trained": False}

    scores = anomaly_detector.analyze(latest)
    return {
        "anomalies": [s.model_dump() for s in scores],
        "model_trained": anomaly_detector._is_trained,
        "samples_collected": metrics_store.size,
    }


@router.post("/anomalies/inject")
async def inject_anomaly(service: str, anomaly_type: str = "latency_spike"):
    """
    Inject a synthetic anomaly for demo/testing purposes.
    Types: latency_spike, memory_leak, error_burst, gpu_saturation
    """
    valid_types = ["latency_spike", "memory_leak", "error_burst", "gpu_saturation"]
    if anomaly_type not in valid_types:
        raise HTTPException(400, f"Invalid anomaly_type. Valid: {valid_types}")

    valid_services = metrics_generator.SERVICES
    if service not in valid_services:
        raise HTTPException(400, f"Invalid service. Valid: {valid_services}")

    metrics_generator.inject_anomaly(service, anomaly_type)
    return {
        "success": True,
        "message": f"Injected {anomaly_type} anomaly on {service}",
        "duration_seconds": 60,
    }


# ─── Incidents ───────────────────────────────────────────────────────────────

@router.get("/incidents", response_model=List[Incident])
async def list_incidents(
    status: Optional[str] = None,
    limit: int = Query(50, ge=1, le=200),
):
    """List all incidents"""
    incidents = incident_store.get_all(limit)
    if status:
        incidents = [i for i in incidents if i.status.value == status]
    return incidents


@router.get("/incidents/active", response_model=List[Incident])
async def list_active_incidents():
    """Get all currently active incidents"""
    return incident_store.get_active()


@router.get("/incidents/{incident_id}", response_model=Incident)
async def get_incident(incident_id: str):
    """Get a specific incident by ID"""
    incident = incident_store.get(incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.patch("/incidents/{incident_id}")
async def update_incident(incident_id: str, update: IncidentUpdate):
    """Update incident status or add notes"""
    from core.models import IncidentStatus

    incident = incident_store.get(incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")

    kwargs = update.model_dump(exclude_none=True)
    updated = incident_store.update_incident(incident_id, **kwargs)
    return updated


@router.post("/incidents/{incident_id}/similar")
async def get_similar_incidents(incident_id: str):
    """Retrieve similar past incidents from RAG memory"""
    incident = incident_store.get(incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")

    similar = await incident_memory.retrieve_similar(incident, top_k=5)
    return {"incident_id": incident_id, "similar": similar}


# ─── Agent ───────────────────────────────────────────────────────────────────

@router.post("/agent/analyze/{incident_id}")
async def trigger_agent_analysis(incident_id: str):
    """Manually trigger LLM analysis for an incident"""
    incident = incident_store.get(incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")

    latest = metrics_store.get_latest()
    if not latest:
        raise HTTPException(status_code=503, detail="No metrics available")

    # Get anomaly for this service
    scores = anomaly_detector.analyze(latest)
    anomaly = next((s for s in scores if s.service == incident.service), None)
    if not anomaly:
        raise HTTPException(status_code=404, detail="No anomaly data for service")

    similar = await incident_memory.retrieve_similar(incident, top_k=3)
    analysis = await llm_analyzer.analyze_incident(incident, anomaly, latest, similar)
    actions = await llm_analyzer.generate_remediation(incident, anomaly, latest)

    incident_store.update_incident(
        incident_id,
        root_cause=analysis,
        llm_analysis=analysis,
        remediation_actions=[a.action for a in actions],
    )

    return {
        "incident_id": incident_id,
        "analysis": analysis,
        "actions": [a.model_dump() for a in actions],
        "similar_incidents": similar,
    }


@router.get("/agent/fingerprints")
async def get_prompt_fingerprints():
    """Get prompt fingerprint performance report"""
    return {"fingerprints": llm_analyzer.get_fingerprint_report()}


# ─── LLM Model Management ─────────────────────────────────────────────────────

@router.get("/llm/models")
async def list_nim_models():
    """List all available NVIDIA NIM models with metadata"""
    from modules.llm.analyzer import NIM_MODELS
    active = llm_analyzer.provider_info.get("model", "")
    return {
        "active_model": active,
        "provider_initialized": llm_analyzer._initialized,
        "models": [
            {"id": mid, "active": mid == active, **meta}
            for mid, meta in NIM_MODELS.items()
        ],
    }


@router.get("/llm/status")
async def get_llm_status():
    """Get current LLM provider status and active model"""
    return llm_analyzer.provider_info


@router.post("/llm/models/switch")
async def switch_nim_model(model_id: str):
    """Hot-swap the active NIM model at runtime"""
    result = await llm_analyzer.switch_model(model_id)
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error"))
    return result


# ─── Events ──────────────────────────────────────────────────────────────────

@router.get("/events/recent")
async def get_recent_events(n: int = Query(20, ge=1, le=100)):
    """Get recent platform events"""
    events = event_bus.get_recent_events(n)
    return {"events": [e.model_dump() for e in events]}


# ─── Health ──────────────────────────────────────────────────────────────────

@router.get("/health")
async def health_check():
    return {
        "status": "ok",
        "version": "1.0.0",
        "ws_connections": ws_manager.connection_count,
        "metrics_samples": metrics_store.size,
        "model_trained": anomaly_detector._is_trained,
        "incident_memory": "qdrant" if not incident_memory._use_fallback else "in-memory",
    }
