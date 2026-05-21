// API client for Sentinel Ops backend
const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export const api = {
  async getDashboard() {
    const res = await fetch(`${BASE_URL}/api/v1/dashboard`);
    return res.json();
  },
  async getLatestMetrics() {
    const res = await fetch(`${BASE_URL}/api/v1/metrics/latest`);
    return res.json();
  },
  async getMetricsHistory(n = 60) {
    const res = await fetch(`${BASE_URL}/api/v1/metrics/history?n=${n}`);
    return res.json();
  },
  async getCurrentAnomalies() {
    const res = await fetch(`${BASE_URL}/api/v1/anomalies/current`);
    return res.json();
  },
  async injectAnomaly(service: string, type: string) {
    const res = await fetch(`${BASE_URL}/api/v1/anomalies/inject?service=${service}&anomaly_type=${type}`, {
      method: 'POST',
    });
    return res.json();
  },
  async getIncidents(status?: string, limit = 50) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (status) params.set('status', status);
    const res = await fetch(`${BASE_URL}/api/v1/incidents?${params}`);
    return res.json();
  },
  async getActiveIncidents() {
    const res = await fetch(`${BASE_URL}/api/v1/incidents/active`);
    return res.json();
  },
  async getIncident(id: string) {
    const res = await fetch(`${BASE_URL}/api/v1/incidents/${id}`);
    return res.json();
  },
  async resolveIncident(id: string) {
    const res = await fetch(`${BASE_URL}/api/v1/incidents/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'resolved' }),
    });
    return res.json();
  },
  async analyzeIncident(id: string) {
    const res = await fetch(`${BASE_URL}/api/v1/agent/analyze/${id}`, { method: 'POST' });
    return res.json();
  },
  async getFingerprints() {
    const res = await fetch(`${BASE_URL}/api/v1/agent/fingerprints`);
    return res.json();
  },
  async getRecentEvents() {
    const res = await fetch(`${BASE_URL}/api/v1/events/recent?n=20`);
    return res.json();
  },
  async getHealth() {
    const res = await fetch(`${BASE_URL}/api/v1/health`);
    return res.json();
  },
  // ── NVIDIA NIM model management ──────────────────────────────────────────
  async getLLMModels() {
    const res = await fetch(`${BASE_URL}/api/v1/llm/models`);
    return res.json();
  },
  async getLLMStatus() {
    const res = await fetch(`${BASE_URL}/api/v1/llm/status`);
    return res.json();
  },
  async switchLLMModel(modelId: string) {
    const res = await fetch(
      `${BASE_URL}/api/v1/llm/models/switch?model_id=${encodeURIComponent(modelId)}`,
      { method: 'POST' }
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Switch failed');
    }
    return res.json();
  },
};

export const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000/ws';
