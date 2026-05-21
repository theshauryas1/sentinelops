"""
Main orchestration loop - ties all modules together
Runs the continuous metrics → anomaly → incident → LLM → agent pipeline
"""
import asyncio
from datetime import datetime
import structlog

from core.models import SeverityLevel, PlatformEvent
from modules.metrics.generator import metrics_generator
from modules.metrics.store import metrics_store
from modules.metrics.incidents import incident_store
from modules.anomaly.detector import anomaly_detector
from modules.llm.analyzer import llm_analyzer
from modules.rag.memory import incident_memory
from modules.events.bus import event_bus, make_event
from modules.events.websocket import ws_manager
from core.config import settings

logger = structlog.get_logger(__name__)

# Minimum anomaly score to create incident
INCIDENT_THRESHOLD = 0.60


async def run_pipeline():
    """
    Core pipeline tick:
    Metrics → Anomaly Detection → Incident Creation → LLM Analysis → Agent Recommendations
    """

    # 1. Generate/collect metrics
    metrics = metrics_generator.generate_snapshot()
    metrics_store.push(metrics)

    # 2. Update anomaly model with latest features
    feature_matrix = metrics_store.get_feature_matrix()
    anomaly_detector.update(feature_matrix)

    # 3. Detect anomalies
    anomaly_scores = anomaly_detector.analyze(metrics)

    # 4. Track LLM prompt fingerprints
    for llm_m in metrics.llm:
        if llm_m.prompt_fingerprint:
            llm_analyzer.track_prompt_fingerprint(
                llm_m.prompt_fingerprint,
                llm_m.prompt_latency_ms,
                llm_m.hallucination_score,
            )

    # 5. Broadcast real-time metrics to dashboard
    metrics_dict = {
        "timestamp": metrics.timestamp.isoformat(),
        "infra": metrics.infra.model_dump(),
        "services": [s.model_dump() for s in metrics.services],
        "llm": [l.model_dump() for l in metrics.llm],
        "anomalies": [a.model_dump() for a in anomaly_scores],
        "anomaly_state": metrics_generator.get_anomaly_state(),
    }
    await ws_manager.broadcast_metrics(metrics_dict)

    # 6. Process high-scoring anomalies
    for anomaly in anomaly_scores:
        if anomaly.anomaly_score >= INCIDENT_THRESHOLD and anomaly.is_anomaly:
            await _handle_anomaly(anomaly, metrics)

    # 7. Broadcast events
    recent_events = event_bus.get_recent_events(5)
    if recent_events:
        await ws_manager.broadcast_event({
            "events": [e.model_dump() for e in recent_events]
        })


async def _handle_anomaly(anomaly, metrics):
    """Process a detected anomaly through the full incident pipeline"""

    # Publish event
    event = make_event(
        event_type="anomaly_detected",
        service=anomaly.service,
        payload={"score": anomaly.anomaly_score, "features": anomaly.affected_features},
        severity=anomaly.severity,
    )
    await event_bus.publish(event)
    await ws_manager.broadcast_anomaly(anomaly.model_dump())

    # Create incident (deduped per service)
    incident = incident_store.create_from_anomaly(anomaly, metrics)
    if not incident:
        return  # Already active

    logger.info(
        "incident_created",
        incident_id=incident.id,
        service=incident.service,
        severity=incident.severity.value,
        score=anomaly.anomaly_score,
    )

    # Publish incident event
    incident_event = make_event(
        event_type="incident_created",
        service=incident.service,
        payload={"incident_id": incident.id, "title": incident.title},
        severity=incident.severity,
    )
    await event_bus.publish(incident_event)

    # Retrieve similar incidents from RAG
    similar = await incident_memory.retrieve_similar(incident, top_k=3)
    incident_store.update_incident(incident.id, similar_incidents=similar)

    # LLM root cause analysis
    analysis = await llm_analyzer.analyze_incident(incident, anomaly, metrics, similar)
    incident_store.update_incident(incident.id, root_cause=analysis, llm_analysis=analysis)

    # Agent recommendations
    actions = await llm_analyzer.generate_remediation(incident, anomaly, metrics)
    action_strs = [a.action for a in actions]
    incident_store.update_incident(
        incident.id,
        remediation_actions=action_strs,
    )

    # Store full incident in memory for future retrieval
    updated_incident = incident_store.get(incident.id)
    if updated_incident:
        await incident_memory.store_incident(updated_incident)

    # Broadcast full incident to dashboard
    incident_dict = updated_incident.model_dump() if updated_incident else incident.model_dump()
    incident_dict["actions"] = [a.model_dump() for a in actions]
    incident_dict["similar_incidents"] = similar
    await ws_manager.broadcast_incident(incident_dict)


async def start_pipeline_loop(interval_seconds: int = 5):
    """Run the metrics pipeline continuously"""
    logger.info("pipeline_loop_started", interval=interval_seconds)
    while True:
        try:
            await run_pipeline()
        except Exception as e:
            logger.error("pipeline_error", error=str(e))
        await asyncio.sleep(interval_seconds)
