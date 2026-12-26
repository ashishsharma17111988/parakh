"""Where the real parts are chosen and wired together.

uvicorn parakh.main:app
"""

import asyncio
import logging

from .api import create_app
from .config import load_settings
from .providers import create_llm, settings_for
from .store import MemoryJobStore

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
# Its debug log, which ANTHROPIC_LOG turns on, prints whole requests.
logging.getLogger("anthropic").setLevel(logging.WARNING)

settings = load_settings()
create_llm(settings)  # a wrong provider name should stop the server at once
app = create_app(
    llm_factory=lambda choice=None: create_llm(
        settings_for(settings, choice) if choice else settings, log_messages=settings.log_llm
    ),
    store=MemoryJobStore(),
    queue=asyncio.Queue(maxsize=settings.max_waiting),
    workers=settings.workers,
)
