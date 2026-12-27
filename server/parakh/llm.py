"""The only file that speaks the OpenAI chat API, to OpenAI itself or to any
service that copies it, such as Grok, Gemini or Ollama. The key is sent only in the
Authorization header and never put into an error message or a log."""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from .privacy import describe

log = logging.getLogger("parakh")

MODEL = "gpt-6-luna"
# This model accepts function tools on chat completions only with reasoning off.
REASONING_EFFORT = "none"
TIMEOUT_SECONDS = 60
# These models may think before they answer. The extension waits this long too.
HOSTED_TIMEOUT_SECONDS = 120
# A model on your own computer can take minutes to answer.
COMPATIBLE_TIMEOUT_SECONDS = 300
OPENAI_URL = "https://api.openai.com/v1"
RETRY_DEFAULT_SECONDS = 2
RETRY_CAP_SECONDS = 10

STATUS_MESSAGES = {
    400: "OpenAI could not accept the request. Try again, or review a shorter job text.",
    401: "OpenAI rejected the key. Check it in Parakh settings, or OPENAI_API_KEY in the server's .env file.",
    403: "This key is not allowed to use the model Parakh needs. Check the key's limits at platform.openai.com.",
    404: "OpenAI does not offer the model Parakh uses to this key.",
    429: "OpenAI says the key is out of quota or sending too fast. Check your OpenAI billing and try again in a minute.",
}


class LlmError(Exception):
    pass


def status_error(service: str, status: int, messages: dict[int, str]) -> LlmError:
    """The service's own sentence for this status, or a general one."""
    fallback = (
        f"{service} had a problem on its side. Try again in a minute."
        if status >= 500
        else f"{service} answered with status {status}."
    )
    return LlmError(messages.get(status, fallback))


def log_request(number: int, messages: list, log_messages: bool) -> None:
    log.info("Model call %d: sending %d messages", number, len(messages))
    if log_messages:
        log.info("Request:\n%s", describe(messages))


def _retry_delay(response: httpx.Response) -> float:
    try:
        seconds = float(response.headers.get("retry-after", ""))
    except ValueError:
        return RETRY_DEFAULT_SECONDS
    return min(seconds, RETRY_CAP_SECONDS) if seconds > 0 else RETRY_DEFAULT_SECONDS


class OpenAiClient:
    service = "OpenAI"
    model = MODEL
    base_url = OPENAI_URL
    timeout = TIMEOUT_SECONDS
    status_messages = STATUS_MESSAGES

    def __init__(
        self,
        api_key: str | None,
        *,
        model: str | None = None,
        log_messages: bool = False,
        transport: httpx.AsyncBaseTransport | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        if model:  # the person's own choice, so the messages name it
            self.model = model
            self.status_messages = {
                **STATUS_MESSAGES,
                400: f"OpenAI could not accept the request. Check that the model {model} supports tool calling, "
                "or review a shorter job text.",
                403: f"This key is not allowed to use the model {model}. Check the key's limits at platform.openai.com.",
                404: f"OpenAI has no model called {model} for this key. Check Model name in Parakh settings.",
            }
        self.extra_body = {"reasoning_effort": REASONING_EFFORT}
        self._api_key = api_key
        self._log_messages = log_messages
        self._transport = transport  # tests pass a fake network here
        self._sleep = sleep
        self._calls = 0

    async def _post(self, body: dict) -> httpx.Response:
        headers = {"Authorization": f"Bearer {self._api_key}"} if self._api_key else {}
        try:
            async with httpx.AsyncClient(transport=self._transport, timeout=self.timeout) as http:
                return await http.post(f"{self.base_url}/chat/completions", json=body, headers=headers)
        except httpx.TimeoutException:
            raise LlmError(f"{self.service} did not answer within {self.timeout} seconds. Try again.") from None
        except httpx.HTTPError:
            raise LlmError(
                f"{self.service} could not be reached. Check that it is running and the server's connection."
            ) from None

    def _check_key(self) -> None:
        if not self._api_key:
            raise LlmError(
                "No OpenAI key is set. Add it in Parakh settings, or OPENAI_API_KEY in the server's .env file."
            )

    async def chat(self, messages: list, tools: list) -> dict:
        self._check_key()
        self._calls += 1
        log_request(self._calls, messages, self._log_messages)

        body = {"model": self.model, **self.extra_body, "messages": messages, "tools": tools}
        response = await self._post(body)
        # Some models the person can choose have no reasoning setting and refuse it.
        refused = response.text.lower().replace("_", "")  # Grok has spelled it reasoningEffort
        if response.status_code == 400 and "reasoning_effort" in body and "reasoningeffort" in refused:
            del body["reasoning_effort"]
            response = await self._post(body)
        if response.status_code == 429:
            await self._sleep(_retry_delay(response))
            response = await self._post(body)
        if response.status_code != 200:
            raise status_error(self.service, response.status_code, self.status_messages)

        try:
            data = response.json()
            message = data["choices"][0]["message"]
            if message["role"] != "assistant":
                raise ValueError("not a reply")
        except (ValueError, LookupError, TypeError):
            raise LlmError(f"{self.service} sent a reply without a message. Try again.") from None

        asked = [(call.get("function") or {}).get("name") for call in message.get("tool_calls") or []]
        log.info(
            "Reply %d: %s. Tokens: %s",
            self._calls,
            f"asks for {', '.join(map(str, asked))}" if asked else "final answer",
            (data.get("usage") or {}).get("total_tokens", "not given"),
        )
        if self._log_messages:
            log.info("Reply:\n%s", describe([message], messages))
        return message


class HostedClient(OpenAiClient):
    """A named service on the internet with the same API. providers.py lists them."""

    timeout = HOSTED_TIMEOUT_SECONDS

    def __init__(
        self, api_key: str | None, *, service: str, base_url: str, model: str, extra_body: dict, **options: Any
    ) -> None:
        super().__init__(api_key, **options)
        self.service = service
        self.base_url = base_url
        self.model = model
        self.extra_body = extra_body
        self.status_messages = {
            # Some services answer 400, not 401, to a wrong key.
            400: f"{service} could not accept the request. Check the key, and that the model {model} supports tool calling.",
            401: f"{service} rejected the key. Check it in Parakh settings, or PARAKH_API_KEY in the server's .env file.",
            402: f"Your {service} account is out of credit. Add some and try again.",
            403: f"{service} does not allow this key to use the model {model}. Check the key's limits and your credit.",
            404: f"{service} has no model called {model} that fits this request. Check Model name in Parakh settings.",
            429: f"{service} says the key is out of quota or sending too fast. Check your billing and try again in a minute.",
        }

    def _check_key(self) -> None:
        if not self._api_key:
            raise LlmError(
                f"No {self.service} key is set. Add it in Parakh settings, or PARAKH_API_KEY in the server's .env file."
            )


class CompatibleClient(OpenAiClient):
    """Any other service with the same API. It needs an address and a model, and
    a key only if the service asks for one."""

    service = "The model service"
    timeout = COMPATIBLE_TIMEOUT_SECONDS

    def __init__(self, api_key: str | None, *, base_url: str, model: str, **options: Any) -> None:
        super().__init__(api_key, **options)
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.extra_body = {}
        self.status_messages = {
            400: "The model service could not accept the request. Check that the model in PARAKH_MODEL supports tool calling.",
            401: "The model service rejected the key. Check it in Parakh settings, or PARAKH_API_KEY in the server's .env file.",
            403: "The model service did not allow this request. Check the key in Parakh settings or the server's .env file.",
            404: f"The model service has no model called {model}, or PARAKH_BASE_URL is wrong. With Ollama, run: ollama pull {model}",
            429: "The model service says requests are too fast or the key is out of quota. Try again in a minute.",
        }

    def _check_key(self) -> None:
        pass
