"""
Pydantic models for the Sentinel Ops platform
"""
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime
from enum import Enum
import uuid


class SeverityLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class IncidentStatus(str, Enum):
    ACTIVE = "active"
    INVESTIGATING = "investigating"
    RESOLVED = "resolved"
    SUPPRESSED = "suppressed"


# ──────────────────────────────────────────────
# Metrics Models
# ──────────────────────────────────────────────

class InfraMetrics(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    cpu_percent: float = Field(..., ge=0, le=100)
    memory_percent: float = Field(..., ge=0, le=100)
    memory_used_gb: float
    disk_percent: float = Field(..., ge=0, le=100)
    network_in_mb: float
    network_out_mb: float
    pod_restarts: int = 0
    active_pods: int = 0


class LLMMetrics(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    service: str
    prompt_latency_ms: float
    token_input: int
    token_output: int
    token_cost_usd: float
    hallucination_score: float = Field(..., ge=0, le=1)
    retrieval_relevance: float = Field(..., ge=0, le=1)
    context_size: int
    failed_completions: int = 0
    prompt_fingerprint: Optional[str] = None


class ServiceMetrics(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    service: str
    latency_p50_ms: float
    latency_p95_ms: float
    latency_p99_ms: float
    error_rate: float = Field(..., ge=0, le=1)
    request_volume: int
    gpu_utilization: Optional[float] = None
    gpu_memory_percent: Optional[float] = None


class AggregatedMetrics(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    infra: InfraMetrics
    llm: List[LLMMetrics] = []
    services: List[ServiceMetrics] = []


# ──────────────────────────────────────────────
# Anomaly Models
# ──────────────────────────────────────────────

class AnomalyScore(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    service: str
    anomaly_score: float  # 0-1, higher = more anomalous
    severity: SeverityLevel
    affected_features: List[str]
    feature_contributions: Dict[str, float]
    is_anomaly: bool


# ──────────────────────────────────────────────
# Incident Models
# ──────────────────────────────────────────────

class Incident(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    title: str
    description: str
    severity: SeverityLevel
    status: IncidentStatus = IncidentStatus.ACTIVE
    service: str
    anomaly_score: float
    affected_metrics: Dict[str, Any] = {}
    root_cause: Optional[str] = None
    llm_analysis: Optional[str] = None
    similar_incidents: List[Dict[str, Any]] = []
    remediation_actions: List[str] = []
    resolved_at: Optional[datetime] = None
    tags: List[str] = []


class IncidentUpdate(BaseModel):
    status: Optional[IncidentStatus] = None
    root_cause: Optional[str] = None
    resolution_notes: Optional[str] = None


# ──────────────────────────────────────────────
# Agent Models
# ──────────────────────────────────────────────

class RemediationAction(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    action: str
    description: str
    risk_level: str  # low, medium, high
    estimated_impact: str
    command: Optional[str] = None  # actual command if executable
    executable: bool = False


class AgentRecommendation(BaseModel):
    incident_id: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    root_cause_analysis: str
    confidence: float = Field(..., ge=0, le=1)
    actions: List[RemediationAction]
    urgency: str
    similar_past_incidents: List[str] = []
    predicted_resolution_time: Optional[str] = None


# ──────────────────────────────────────────────
# Event Stream Models
# ──────────────────────────────────────────────

class PlatformEvent(BaseModel):
    event_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    event_type: str  # latency_spike, anomaly_detected, incident_created, etc.
    service: str
    payload: Dict[str, Any] = {}
    severity: Optional[SeverityLevel] = None


# ──────────────────────────────────────────────
# Dashboard Models
# ──────────────────────────────────────────────

class DashboardState(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    active_incidents: int
    total_incidents_today: int
    resolved_incidents_today: int
    avg_anomaly_score: float
    system_health: str  # healthy, degraded, critical
    total_llm_tokens_today: int
    total_llm_cost_today: float
    services: List[Dict[str, Any]] = []


class HealthStatus(BaseModel):
    status: str
    version: str
    uptime_seconds: float
    components: Dict[str, str]
