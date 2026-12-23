"""Where the real parts are chosen and wired together.

    uvicorn parakh.main:app
"""

import asyncio
import logging

from .api import create_app
from .config import load_settings
from .llm import OpenAiClient
from .store import MemoryJobStore

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)

settings = load_settings()
app = create_app(
    llm_factory=lambda: OpenAiClient(settings.openai_api_key, log_messages=settings.log_llm),
    store=MemoryJobStore(),
    queue=asyncio.Queue(maxsize=settings.max_waiting),
    workers=settings.workers,
)
