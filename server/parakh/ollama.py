"""The models already in Ollama, so the person can pick one instead of typing its name."""

from urllib.parse import urljoin

import httpx

from .llm import LlmError
from .providers import OLLAMA_URL

NOT_FOUND = "Ollama was not found on this computer. Open it, then press Test connection."
TIMEOUT_SECONDS = 5


async def installed_models(transport: httpx.AsyncBaseTransport | None = None) -> list[str]:
    try:
        async with httpx.AsyncClient(transport=transport, timeout=TIMEOUT_SECONDS) as http:
            response = await http.get(urljoin(OLLAMA_URL, "/api/tags"))
            models = response.json().get("models") or []
    except (httpx.HTTPError, ValueError):
        raise LlmError(NOT_FOUND) from None
    # An older Ollama does not say what a model can do.
    return [model["name"] for model in models if "tools" in model.get("capabilities", ["tools"])]
