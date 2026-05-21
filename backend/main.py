"""
Sentinel Ops - Agentic MLOps Platform
FastAPI Application Entry Point
"""
import asyncio
import time
from contextlib import asynccontextmanager
import structlog
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from core.config import settings
from api.routes import router
from modules.events.bus import event_bus
from modules.events.websocket import ws_manager
from modules.llm.analyzer import llm_analyzer
from modules.rag.memory import incident_memory
from modules.agent.orchestrator import start_pipeline_loop

# Configure structured logging
import logging
structlog.configure(
    processors=[
        structlog.stdlib.filter_by_level,
        structlog.stdlib.add_logger_name,
        structlog.stdlib.add_log_level,
        structlog.stdlib.PositionalArgumentsFormatter(),
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
        structlog.processors.JSONRenderer(),
    ],
    logger_factory=structlog.stdlib.LoggerFactory(),
    wrapper_class=structlog.stdlib.BoundLogger,
    cache_logger_on_first_use=True,
)
logging.basicConfig(level=logging.INFO)

logger = structlog.get_logger(__name__)

START_TIME = time.time()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifecycle management"""
    logger.info("sentinel_ops_starting", version="1.0.0")

    # Initialize modules
    await event_bus.initialize(settings.redis_url)
    await llm_analyzer.initialize(
        api_key=settings.nvidia_api_key,
        base_url=settings.nim_base_url,
        model=settings.llm_model,
    )
    await incident_memory.initialize(settings.qdrant_url, settings.embedding_model)

    # Start the pipeline loop as background task
    pipeline_task = asyncio.create_task(
        start_pipeline_loop(settings.metrics_scrape_interval)
    )

    logger.info("sentinel_ops_ready", interval=settings.metrics_scrape_interval)
    yield

    # Cleanup
    pipeline_task.cancel()
    logger.info("sentinel_ops_shutdown")


# Create FastAPI app
app = FastAPI(
    title="Sentinel Ops - Agentic MLOps Platform",
    description="Autonomous AI Infrastructure Reliability Platform with anomaly detection, LLM observability, and agentic remediation",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_cors_list() + ["*"],  # Wide open for dev
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API routes
app.include_router(router, prefix="/api/v1")


# ─── WebSocket Endpoint ───────────────────────────────────────────────────────

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket for real-time dashboard updates"""
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection alive, receiving ping/pong
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception as e:
        logger.error("ws_error", error=str(e))
        ws_manager.disconnect(websocket)


# ─── Root ─────────────────────────────────────────────────────────────────────

@app.get("/")
async def root():
    uptime = time.time() - START_TIME
    return {
        "name": "Sentinel Ops",
        "tagline": "Agentic MLOps Platform for Autonomous AI Infrastructure Reliability",
        "version": "1.0.0",
        "status": "operational",
        "uptime_seconds": round(uptime, 2),
        "docs": "/docs",
        "websocket": "/ws",
        "api": "/api/v1",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.debug,
        log_level="info",
    )
