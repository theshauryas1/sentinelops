"""
Event Stream - manages pub/sub events via Redis (falls back to in-process queue)
"""
import asyncio
import json
from datetime import datetime
from typing import List, Callable, Awaitable
import structlog

from core.models import PlatformEvent, SeverityLevel

logger = structlog.get_logger(__name__)

# Type alias
EventHandler = Callable[[PlatformEvent], Awaitable[None]]


class EventBus:
    """
    Event bus with Redis pub/sub backend.
    Falls back to an in-process asyncio queue if Redis is unavailable.
    """

    CHANNEL = "sentinel:events"
    MAX_FALLBACK_SIZE = 1000

    def __init__(self):
        self._redis = None
        self._use_fallback = True
        self._fallback_queue: asyncio.Queue = asyncio.Queue(maxsize=self.MAX_FALLBACK_SIZE)
        self._handlers: List[EventHandler] = []
        self._recent_events: List[PlatformEvent] = []
        self._max_recent = 100

    async def initialize(self, redis_url: str):
        try:
            import redis.asyncio as aioredis
            self._redis = aioredis.from_url(redis_url, socket_timeout=2)
            await self._redis.ping()
            self._use_fallback = False
            logger.info("event_bus_initialized", backend="redis")

            # Start listener
            asyncio.create_task(self._redis_listener())
        except Exception as e:
            logger.warning("redis_unavailable", error=str(e), fallback="in-process")
            self._use_fallback = True
            asyncio.create_task(self._fallback_listener())

    def subscribe(self, handler: EventHandler):
        """Register a handler to receive all events"""
        self._handlers.append(handler)

    async def publish(self, event: PlatformEvent):
        """Publish an event to all subscribers"""
        # Store in recent events
        self._recent_events.append(event)
        if len(self._recent_events) > self._max_recent:
            self._recent_events.pop(0)

        if not self._use_fallback and self._redis:
            try:
                await self._redis.publish(self.CHANNEL, event.model_dump_json())
                return
            except Exception as e:
                logger.error("redis_publish_failed", error=str(e))

        # Fallback: put in queue
        try:
            self._fallback_queue.put_nowait(event)
        except asyncio.QueueFull:
            # Drop oldest
            try:
                self._fallback_queue.get_nowait()
                self._fallback_queue.put_nowait(event)
            except Exception:
                pass

    async def _dispatch(self, event: PlatformEvent):
        """Dispatch event to all registered handlers"""
        for handler in self._handlers:
            try:
                await handler(event)
            except Exception as e:
                logger.error("event_handler_failed", error=str(e))

    async def _redis_listener(self):
        """Listen to Redis pub/sub channel"""
        try:
            pubsub = self._redis.pubsub()
            await pubsub.subscribe(self.CHANNEL)
            async for message in pubsub.listen():
                if message["type"] == "message":
                    try:
                        data = json.loads(message["data"])
                        event = PlatformEvent(**data)
                        await self._dispatch(event)
                    except Exception as e:
                        logger.error("redis_message_parse_failed", error=str(e))
        except Exception as e:
            logger.error("redis_listener_failed", error=str(e))

    async def _fallback_listener(self):
        """Process events from in-process queue"""
        while True:
            try:
                event = await self._fallback_queue.get()
                await self._dispatch(event)
            except Exception as e:
                logger.error("fallback_listener_error", error=str(e))
                await asyncio.sleep(0.1)

    def get_recent_events(self, n: int = 20) -> List[PlatformEvent]:
        return self._recent_events[-n:]


def make_event(event_type: str, service: str, payload: dict, severity: SeverityLevel = None) -> PlatformEvent:
    return PlatformEvent(
        event_type=event_type,
        service=service,
        payload=payload,
        severity=severity,
    )


# Singleton
event_bus = EventBus()
