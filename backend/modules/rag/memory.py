"""
RAG Incident Memory - stores and retrieves similar past incidents using vector search
Uses Qdrant + sentence-transformers. Falls back to in-memory cosine similarity.
"""
import asyncio
import json
import uuid
from typing import List, Optional
from datetime import datetime
import structlog

from core.models import Incident

logger = structlog.get_logger(__name__)


class IncidentMemory:
    """
    RAG-powered incident memory.
    Stores incidents as embeddings and retrieves similar ones during new incidents.
    Falls back to keyword matching if Qdrant is unavailable.
    """

    COLLECTION_NAME = "sentinel_incidents"
    VECTOR_DIM = 384

    def __init__(self):
        self._qdrant = None
        self._embedder = None
        self._initialized = False
        self._fallback_store: List[dict] = []
        self._use_fallback = False

    async def initialize(self, qdrant_url: str, embedding_model: str = "all-MiniLM-L6-v2"):
        """Initialize Qdrant client and embedding model"""
        try:
            from qdrant_client import QdrantClient
            from qdrant_client.models import Distance, VectorParams
            from sentence_transformers import SentenceTransformer

            # Initialize embedder
            logger.info("loading_embedder", model=embedding_model)
            self._embedder = await asyncio.to_thread(SentenceTransformer, embedding_model)

            # Initialize Qdrant
            self._qdrant = QdrantClient(url=qdrant_url, timeout=5)

            # Create collection if not exists
            collections = await asyncio.to_thread(self._qdrant.get_collections)
            names = [c.name for c in collections.collections]

            if self.COLLECTION_NAME not in names:
                await asyncio.to_thread(
                    self._qdrant.create_collection,
                    collection_name=self.COLLECTION_NAME,
                    vectors_config=VectorParams(size=self.VECTOR_DIM, distance=Distance.COSINE),
                )
                logger.info("qdrant_collection_created", name=self.COLLECTION_NAME)

            self._initialized = True
            logger.info("incident_memory_initialized", backend="qdrant")

            # Seed with historical incidents
            await self._seed_historical_incidents()

        except Exception as e:
            logger.warning("qdrant_unavailable", error=str(e), fallback="in-memory")
            self._use_fallback = True
            await self._seed_historical_incidents()

    async def _embed(self, text: str) -> List[float]:
        if self._embedder:
            embedding = await asyncio.to_thread(self._embedder.encode, text)
            return embedding.tolist()
        return []

    async def store_incident(self, incident: Incident):
        """Store incident in vector DB"""
        text = f"{incident.title} {incident.description} {' '.join(incident.tags)}"

        payload = {
            "id": incident.id,
            "title": incident.title,
            "description": incident.description,
            "severity": incident.severity.value,
            "service": incident.service,
            "tags": incident.tags,
            "timestamp": incident.timestamp.isoformat(),
            "root_cause": incident.root_cause or "",
            "resolution": " | ".join(incident.remediation_actions[:3]) if incident.remediation_actions else "",
        }

        if self._initialized and not self._use_fallback:
            try:
                embedding = await self._embed(text)
                await asyncio.to_thread(
                    self._qdrant.upsert,
                    collection_name=self.COLLECTION_NAME,
                    points=[{
                        "id": str(uuid.uuid4()),
                        "vector": embedding,
                        "payload": payload,
                    }],
                )
                logger.debug("incident_stored_qdrant", incident_id=incident.id)
            except Exception as e:
                logger.error("qdrant_store_failed", error=str(e))
                self._fallback_store.append({"text": text, **payload})
        else:
            self._fallback_store.append({"text": text, **payload})

    async def retrieve_similar(self, incident: Incident, top_k: int = 3) -> List[dict]:
        """Find similar past incidents"""
        query = f"{incident.title} {' '.join(incident.tags)} {incident.service}"

        if self._initialized and not self._use_fallback:
            try:
                embedding = await self._embed(query)
                results = await asyncio.to_thread(
                    self._qdrant.search,
                    collection_name=self.COLLECTION_NAME,
                    query_vector=embedding,
                    limit=top_k + 1,  # +1 to potentially filter out self
                    score_threshold=0.3,
                )
                return [
                    {**r.payload, "similarity": round(r.score, 3)}
                    for r in results
                    if r.payload.get("id") != incident.id
                ][:top_k]
            except Exception as e:
                logger.error("qdrant_search_failed", error=str(e))

        # Fallback: keyword matching
        return self._fallback_retrieve(query, incident.id, top_k)

    def _fallback_retrieve(self, query: str, exclude_id: str, top_k: int) -> List[dict]:
        """Simple keyword-based retrieval as fallback"""
        query_words = set(query.lower().split())
        scored = []

        for item in self._fallback_store:
            if item.get("id") == exclude_id:
                continue
            item_words = set(item.get("text", "").lower().split())
            overlap = len(query_words & item_words)
            if overlap > 0:
                scored.append((overlap / max(len(query_words), 1), item))

        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            {**item, "similarity": round(score, 3)}
            for score, item in scored[:top_k]
        ]

    async def _seed_historical_incidents(self):
        """Seed the incident store with realistic historical incidents for demo"""
        historical = [
            {
                "id": str(uuid.uuid4()),
                "title": "GPU Memory Leak - llm-inference",
                "description": "GPU memory gradually increased to 95% over 6 hours causing OOMKills",
                "severity": "high",
                "service": "llm-inference",
                "tags": ["memory_pressure", "gpu_saturation"],
                "timestamp": "2026-05-15T08:30:00",
                "root_cause": "Model weights not released after batched inference, accumulating across request cycles",
                "resolution": "Restart inference pods | Implement explicit CUDA cache clearing after each batch | Add memory circuit breaker",
                "text": "GPU Memory Leak llm-inference memory pressure gpu saturation OOMKill",
            },
            {
                "id": str(uuid.uuid4()),
                "title": "Retrieval Pipeline Timeout Cascade",
                "description": "Vector store timeouts causing cascading LLM failures with 38% error rate",
                "severity": "critical",
                "service": "retrieval-pipeline",
                "tags": ["high_latency", "high_error_rate", "hallucination_spike"],
                "timestamp": "2026-05-12T14:15:00",
                "root_cause": "Qdrant index rebuilding during peak traffic caused 8s query timeouts, LLM fell back to non-retrieval mode",
                "resolution": "Route to secondary Qdrant replica | Schedule index rebuilds during low-traffic windows",
                "text": "Retrieval pipeline timeout vector store hallucination spike error rate cascade",
            },
            {
                "id": str(uuid.uuid4()),
                "title": "Embedding Service Throughput Degradation",
                "description": "Embedding latency increased 5x reducing RAG pipeline throughput by 70%",
                "severity": "high",
                "service": "embedding-service",
                "tags": ["high_latency", "cpu_saturation"],
                "timestamp": "2026-05-10T11:00:00",
                "root_cause": "CPU-bound embedding computation competing with OS processes after kernel update",
                "resolution": "Pin embedding workers to dedicated CPU cores | Scale replicas from 2 to 4",
                "text": "Embedding service latency CPU throughput degradation batch",
            },
            {
                "id": str(uuid.uuid4()),
                "title": "LLM Token Budget Explosion",
                "description": "Prompt fingerprint 'rag_query_v2' generating 10x expected token output",
                "severity": "medium",
                "service": "llm-inference",
                "tags": ["hallucination_spike"],
                "timestamp": "2026-05-08T16:45:00",
                "root_cause": "Missing stop sequence in rag_query_v2 template causing model to continue generating",
                "resolution": "Add explicit stop sequences | Implement max_token hard limit | Alert on prompt_fingerprint cost anomalies",
                "text": "Token budget explosion prompt fingerprint hallucination cost LLM output",
            },
            {
                "id": str(uuid.uuid4()),
                "title": "API Gateway 502 Error Burst",
                "description": "30% 502 error rate on API gateway due to backend connection pool exhaustion",
                "severity": "critical",
                "service": "api-gateway",
                "tags": ["high_error_rate", "high_latency"],
                "timestamp": "2026-05-05T09:20:00",
                "root_cause": "Slow inference responses (>30s) holding connections, exhausting 100-connection pool",
                "resolution": "Implement async request handling | Set inference timeout to 25s | Scale connection pool to 500",
                "text": "API gateway 502 error connection pool exhaustion timeout",
            },
        ]

        for h in historical:
            if self._initialized and not self._use_fallback:
                try:
                    embedding = await self._embed(h["text"])
                    await asyncio.to_thread(
                        self._qdrant.upsert,
                        collection_name=self.COLLECTION_NAME,
                        points=[{
                            "id": str(uuid.uuid4()),
                            "vector": embedding,
                            "payload": h,
                        }],
                    )
                except Exception:
                    self._fallback_store.append(h)
            else:
                self._fallback_store.append(h)

        logger.info("historical_incidents_seeded", count=len(historical))


# Singleton
incident_memory = IncidentMemory()
