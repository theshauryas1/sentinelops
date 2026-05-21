"""
WebSocket Manager - broadcast real-time updates to dashboard clients
"""
import asyncio
import json
from typing import Set
from fastapi import WebSocket
import structlog

logger = structlog.get_logger(__name__)


class WebSocketManager:
    """Manages WebSocket connections and broadcasts real-time data to all clients"""

    def __init__(self):
        self._connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self._connections.add(websocket)
        logger.info("ws_client_connected", total=len(self._connections))

    def disconnect(self, websocket: WebSocket):
        self._connections.discard(websocket)
        logger.info("ws_client_disconnected", total=len(self._connections))

    async def broadcast(self, message: dict):
        """Broadcast JSON message to all connected clients"""
        if not self._connections:
            return

        data = json.dumps(message, default=str)
        dead = set()

        for ws in self._connections:
            try:
                await ws.send_text(data)
            except Exception:
                dead.add(ws)

        for ws in dead:
            self._connections.discard(ws)

    async def broadcast_metrics(self, metrics_dict: dict):
        await self.broadcast({"type": "metrics_update", "data": metrics_dict})

    async def broadcast_incident(self, incident_dict: dict):
        await self.broadcast({"type": "incident_created", "data": incident_dict})

    async def broadcast_anomaly(self, anomaly_dict: dict):
        await self.broadcast({"type": "anomaly_detected", "data": anomaly_dict})

    async def broadcast_event(self, event_dict: dict):
        await self.broadcast({"type": "platform_event", "data": event_dict})

    @property
    def connection_count(self) -> int:
        return len(self._connections)


# Singleton
ws_manager = WebSocketManager()
