// Type definitions for Sentinel Ops

export type Severity = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'active' | 'investigating' | 'resolved' | 'suppressed';

export interface InfraMetrics {
  timestamp: string;
  cpu_percent: number;
  memory_percent: number;
  memory_used_gb: number;
  disk_percent: number;
  network_in_mb: number;
  network_out_mb: number;
  pod_restarts: number;
  active_pods: number;
}

export interface LLMMetrics {
  timestamp: string;
  service: string;
  prompt_latency_ms: number;
  token_input: number;
  token_output: number;
  token_cost_usd: number;
  hallucination_score: number;
  retrieval_relevance: number;
  context_size: number;
  failed_completions: number;
  prompt_fingerprint?: string;
}

export interface ServiceMetrics {
  timestamp: string;
  service: string;
  latency_p50_ms: number;
  latency_p95_ms: number;
  latency_p99_ms: number;
  error_rate: number;
  request_volume: number;
  gpu_utilization?: number;
  gpu_memory_percent?: number;
}

export interface AnomalyScore {
  timestamp: string;
  service: string;
  anomaly_score: number;
  severity: Severity;
  affected_features: string[];
  feature_contributions: Record<string, number>;
  is_anomaly: boolean;
}

export interface Incident {
  id: string;
  timestamp: string;
  title: string;
  description: string;
  severity: Severity;
  status: IncidentStatus;
  service: string;
  anomaly_score: number;
  affected_metrics: Record<string, unknown>;
  root_cause?: string;
  llm_analysis?: string;
  similar_incidents: Array<Record<string, unknown>>;
  remediation_actions: string[];
  resolved_at?: string;
  tags: string[];
  actions?: RemediationAction[];
}

export interface RemediationAction {
  id: string;
  action: string;
  description: string;
  risk_level: string;
  estimated_impact: string;
  command?: string;
  executable: boolean;
}

export interface DashboardState {
  timestamp: string;
  active_incidents: number;
  total_incidents_today: number;
  resolved_incidents_today: number;
  avg_anomaly_score: number;
  system_health: 'healthy' | 'degraded' | 'critical';
  total_llm_tokens_today: number;
  total_llm_cost_today: number;
  services: ServiceStatus[];
}

export interface ServiceStatus {
  name: string;
  latency_p50: number;
  error_rate: number;
  status: 'normal' | 'anomaly';
  anomaly_score: number;
}

export interface PlatformEvent {
  event_id: string;
  timestamp: string;
  event_type: string;
  service: string;
  payload: Record<string, unknown>;
  severity?: Severity;
}

export interface WSMessage {
  type: 'metrics_update' | 'incident_created' | 'anomaly_detected' | 'platform_event';
  data: unknown;
}

export interface MetricsSnapshot {
  timestamp: string;
  infra: InfraMetrics;
  services: ServiceMetrics[];
  llm: LLMMetrics[];
  anomalies: AnomalyScore[];
  anomaly_state: {
    active: boolean;
    service: string | null;
    type: string | null;
    countdown: number;
  };
}
