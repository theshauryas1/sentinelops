"""
Sentinel Ops - Agentic MLOps Platform
Core Configuration
"""
try:
    from pydantic_settings import BaseSettings
except ImportError:
    from pydantic import BaseSettings  # type: ignore
from typing import List
import os


class Settings(BaseSettings):
    # App
    app_name: str = "Sentinel Ops"
    app_version: str = "1.0.0"
    environment: str = "development"
    debug: bool = True

    # LLM — NVIDIA NIM (OpenAI-compatible)
    llm_provider: str = "nvidia"
    llm_model: str = "meta/llama-3.1-8b-instruct"
    nvidia_api_key: str = ""
    nim_base_url: str = "https://integrate.api.nvidia.com/v1"

    # Redis
    redis_url: str = "redis://localhost:6379"
    redis_host: str = "localhost"
    redis_port: int = 6379

    # Qdrant
    qdrant_url: str = "http://localhost:6333"
    qdrant_collection: str = "incidents"

    # Anomaly Detection
    anomaly_contamination: float = 0.05
    anomaly_window_size: int = 100

    # Metrics
    metrics_scrape_interval: int = 5
    synthetic_metrics: bool = True

    # CORS
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Embedding
    embedding_model: str = "all-MiniLM-L6-v2"
    vector_dim: int = 384

    def get_cors_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",")]

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
