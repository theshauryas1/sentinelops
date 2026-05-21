# 🛡️ Sentinel Ops — Agentic MLOps Platform

> **Autonomous AI Infrastructure Reliability** — An AI Site Reliability Engineer (SRE) for your ML stack.

![Dashboard](./docs/dashboard.png)

## What Is This?

Sentinel Ops is a full-stack **Agentic MLOps Platform** that demonstrates production-grade thinking across:

| Capability | Implementation |
|---|---|
| **Distributed Systems** | Event-driven Redis pub/sub architecture |
| **MLOps** | Isolation Forest anomaly detection, rolling retraining |
| **LLMOps** | Prompt fingerprinting, hallucination tracking, token cost |
| **Agent Systems** | Agentic remediation recommendation engine |
| **Observability** | Real-time WebSocket metrics pipeline |
| **RAG** | Qdrant-powered incident memory retrieval |

---

## Architecture

```
Synthetic Metrics Generator (CPU, RAM, latency, GPU, tokens, hallucination rate)
        ↓
   Event Bus (Redis pub/sub → in-process fallback)
        ↓
   Anomaly Detector (Isolation Forest, 9-feature, rolling retrain)
        ↓
   Incident Store (deduped per service, severity-classified)
        ↓
   LLM Analyzer (Gemini 1.5 Flash → rule-based fallback)
        ↓
   RAG Memory (Qdrant + sentence-transformers → keyword fallback)
        ↓
   Agent Recommendations (risk-classified remediation actions)
        ↓
   Dashboard (Next.js + WebSocket real-time updates)
```

---

## Tech Stack

| Layer | Tech |
|---|---|
| **API** | FastAPI + Uvicorn |
| **Dashboard** | Next.js 16 + Recharts |
| **ML** | scikit-learn (Isolation Forest) |
| **Event Bus** | Redis pub/sub (in-process fallback) |
| **Vector DB** | Qdrant + sentence-transformers |
| **LLM** | Google Gemini 1.5 Flash (rule-based fallback) |
| **Deploy** | Docker Compose |

---

## Quick Start (Local Dev)

### Prerequisites
- Python 3.11+
- Node.js 20+

### 1. Backend

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env
# Optionally add your GEMINI_API_KEY to .env
python -m uvicorn main:app --reload --port 8000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:3000**

---

## Docker Compose (Full Stack)

```bash
# Add your Gemini API key (optional)
echo "GEMINI_API_KEY=your_key" > .env

docker-compose up --build
```

Services:
- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- Qdrant UI: http://localhost:6333/dashboard

---

## Demo: Inject an Anomaly

Go to **Incidents → Inject Anomaly** and trigger:

| Anomaly Type | Effect |
|---|---|
| `latency_spike` | P50→P99 latency explodes 5-12x |
| `memory_leak` | Memory climbs 2.5% per tick |
| `error_burst` | Error rate spikes to 30-60% |
| `gpu_saturation` | GPU util/memory saturates |

Watch the pipeline: **Anomaly detected → Incident created → LLM analyzes → RAG retrieves similar → Agent recommends fix**

---

## Dashboard Panels

- **Overview** — KPIs, service health matrix, anomaly timeline
- **Incidents** — Active incident queue, detail drawer, RAG similar incidents, agent actions
- **Infrastructure** — CPU/Memory/Network/Pod charts, per-service latency table
- **LLM Ops** — Hallucination rate, retrieval relevance, token costs, prompt fingerprints
- **Anomaly Engine** — Per-service scores, feature contributions, algorithm details
- **Event Stream** — Live Redis pub/sub log with event distribution

---

## Modules

```
backend/
├── modules/
│   ├── metrics/      # Synthetic generator + ring buffer store + incident store
│   ├── anomaly/      # Isolation Forest detector (rolling retrain)
│   ├── llm/          # Gemini analyzer + prompt fingerprinting
│   ├── rag/          # Qdrant incident memory + keyword fallback
│   ├── agent/        # Orchestration pipeline loop
│   └── events/       # Redis pub/sub bus + WebSocket manager
├── api/routes.py     # REST endpoints
└── main.py           # FastAPI app + lifespan
```

---

## Resume-Ready Description

> Built an Agentic MLOps platform integrating Isolation Forest anomaly detection, LLM observability with prompt fingerprinting, RAG-powered incident retrieval (Qdrant + sentence-transformers), Kubernetes telemetry monitoring, and AI-driven remediation workflows for autonomous infrastructure reliability. Stack: FastAPI, Next.js, Redis, scikit-learn, Gemini.

---

## Fallback Behavior

Works **without** Redis, Qdrant, or a Gemini API key:

| Component | With External | Without |
|---|---|---|
| Event Bus | Redis pub/sub | In-process asyncio queue |
| Incident Memory | Qdrant vector search | Keyword matching |
| LLM Analysis | Gemini 1.5 Flash | Rule-based analysis |
| Embedding | sentence-transformers | N/A (keyword mode) |
