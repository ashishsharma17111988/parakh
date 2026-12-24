"""How the OpenAI client behaves when the service misbehaves."""

import asyncio

import httpx
import pytest

from parakh.llm import LlmError, OpenAiClient

REPLY = {"choices": [{"message": {"role": "assistant", "content": "ok"}}]}


def chat(answer, slept=None):
    async def sleep(seconds):
        if slept is not None:
            slept.append(seconds)

    llm = OpenAiClient("sk-key", transport=httpx.MockTransport(answer), sleep=sleep)
    return asyncio.run(llm.chat([], []))


@pytest.mark.parametrize(("header", "expected"), [("3", 3), ("999", 10), ("0", 2), ("soon", 2)])
def test_one_retry_after_too_many_requests_with_a_sane_wait(header, expected):
    answers = [httpx.Response(429, headers={"retry-after": header}), httpx.Response(200, json=REPLY)]
    slept = []
    assert chat(lambda request: answers.pop(0), slept)["content"] == "ok"
    assert slept == [expected]


def test_a_second_refusal_is_not_retried_again():
    answers = [httpx.Response(429), httpx.Response(429)]
    with pytest.raises(LlmError, match="out of quota"):
        chat(lambda request: answers.pop(0))
    assert answers == []


@pytest.mark.parametrize(
    ("problem", "words"),
    [(httpx.ReadTimeout("slow"), "did not answer within 60 seconds"), (httpx.ConnectError("down"), "not be reached")],
)
def test_network_trouble_is_explained(problem, words):
    def answer(request):
        raise problem

    with pytest.raises(LlmError, match=words):
        chat(answer)


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, text="not json"),
        httpx.Response(200, json={"choices": []}),
        httpx.Response(200, json={"choices": [{"message": {"role": "user", "content": "x"}}]}),
    ],
)
def test_a_reply_that_is_not_an_assistant_message_is_an_error(response):
    with pytest.raises(LlmError, match="without a message"):
        chat(lambda request: response)


@pytest.mark.parametrize(("status", "words"), [(500, "problem on its side"), (418, "status 418")])
def test_other_statuses_have_a_message(status, words):
    with pytest.raises(LlmError, match=words):
        chat(lambda request: httpx.Response(status))


def test_a_missing_key_says_where_to_put_it():
    with pytest.raises(LlmError, match="OPENAI_API_KEY"):
        asyncio.run(OpenAiClient(None).chat([], []))
