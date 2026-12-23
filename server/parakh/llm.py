"""The only file that talks to OpenAI. The key is sent only in the
Authorization header and never put into an error message or a log."""

import asyncio
import json
import logging

import httpx

log = logging.getLogger("parakh")

MODEL = "gpt-6-luna"
# This model accepts function tools on chat completions only with reasoning off.
REASONING_EFFORT = "none"
TIMEOUT_SECONDS = 60
RETRY_DEFAULT_SECONDS = 2
RETRY_CAP_SECONDS = 10

STATUS_MESSAGES = {
    400: "OpenAI could not accept the request. Try again, or review a shorter job text.",
    401: "OpenAI rejected the key. Check OPENAI_API_KEY in the server's .env file.",
    403: "This key is not allowed to use the model Parakh needs. Check the key's limits at platform.openai.com.",
    404: "OpenAI does not offer the model Parakh uses to this key.",
    429: "OpenAI says the key is out of quota or sending too fast. Check your OpenAI billing and try again in a minute.",
}


class LlmError(Exception):
    pass


def _retry_delay(response):
    try:
        seconds = float(response.headers.get("retry-after", ""))
    except ValueError:
        return RETRY_DEFAULT_SECONDS
    return min(seconds, RETRY_CAP_SECONDS) if seconds > 0 else RETRY_DEFAULT_SECONDS


class OpenAiClient:
    def __init__(self, api_key, *, log_messages=False, transport=None, sleep=asyncio.sleep):
        self._api_key = api_key
        self._log_messages = log_messages
        self._transport = transport  # tests pass a fake network here
        self._sleep = sleep
        self._calls = 0

    async def _post(self, body):
        try:
            async with httpx.AsyncClient(transport=self._transport, timeout=TIMEOUT_SECONDS) as http:
                return await http.post("https://api.openai.com/v1/chat/completions", json=body, headers={"Authorization": f"Bearer {self._api_key}"})
        except httpx.TimeoutException:
            raise LlmError(f"OpenAI did not answer within {TIMEOUT_SECONDS} seconds. Try again.") from None
        except httpx.HTTPError:
            raise LlmError("Could not reach OpenAI. Check the server's connection.") from None

    async def chat(self, messages, tools):
        if not self._api_key:
            raise LlmError("No OpenAI key is set. Add OPENAI_API_KEY to the server's .env file.")
        self._calls += 1
        log.info("Model call %d: sending %d messages", self._calls, len(messages))
        if self._log_messages:
            log.info("Request:\n%s", json.dumps(messages, indent=2))

        body = {"model": MODEL, "reasoning_effort": REASONING_EFFORT, "messages": messages, "tools": tools}
        response = await self._post(body)
        if response.status_code == 429:
            await self._sleep(_retry_delay(response))
            response = await self._post(body)
        if response.status_code != 200:
            fallback = "OpenAI had a problem on its side. Try again in a minute." if response.status_code >= 500 else f"OpenAI answered with status {response.status_code}."
            raise LlmError(STATUS_MESSAGES.get(response.status_code, fallback))

        try:
            data = response.json()
            message = data["choices"][0]["message"]
            assert message["role"] == "assistant"
        except (ValueError, LookupError, TypeError, AssertionError):
            raise LlmError("OpenAI sent a reply without a message. Try again.") from None

        asked = [(call.get("function") or {}).get("name") for call in message.get("tool_calls") or []]
        log.info("Reply %d: %s. Tokens: %s", self._calls, f"asks for {', '.join(map(str, asked))}" if asked else "final answer", (data.get("usage") or {}).get("total_tokens", "not given"))
        if self._log_messages:
            log.info("Reply:\n%s", json.dumps(message, indent=2))
        return message
