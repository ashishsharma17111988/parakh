"""What may be written to the server window: the job, tool names and sizes.
Never a key, the resume or LinkedIn text, preferences, answers or anything the
model wrote about the person (ADR 0018). The patterns match
src/tools/privacy.js in the extension."""

import json
import re
import traceback
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from .tools.job_page import PAGE_TEXT

_PATTERNS = [
    (re.compile(r"\b(?:sk|xai)-[A-Za-z0-9_-]{8,}"), "[key hidden]"),
    (re.compile(r"\bAIza[A-Za-z0-9_-]{20,}"), "[key hidden]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+"), "[key hidden]"),
    (re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]{8,}", re.IGNORECASE), "[key hidden]"),
    (re.compile(r"[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+"), "[email hidden]"),
    (re.compile(r"(linkedin\.com/in/)[^/?#\s\"]+", re.IGNORECASE), r"\1[hidden]"),
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[ID number hidden]"),
    (re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b"), "[ID number hidden]"),
    (re.compile(r"(?<![\w/=.-])(?:\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\w/=-])"), "[phone hidden]"),
    (re.compile(r"(?<![\w/=.-])(?:\+1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w/=-])"), "[phone hidden]"),
]
_PHONE = re.compile(r"(?<![\w/=.-])\+?\(?\d{1,4}\)?(?:[ .-]?\(?\d{2,5}\)?){1,5}(?![\w/=-])")
_SECRET_PARAM = re.compile(
    r"token|key|auth|secret|passw|pwd|session|sig|code|otp|email|mail|phone|mobile|name|user", re.I
)
_NOT_A_NAME = re.compile(
    r"\b(resume|curriculum|vitae|cv|profile|engineer|developer|manager|senior|lead|analyst|consultant)\b", re.I
)


def _phone(found: re.Match[str]) -> str:
    text = found[0]
    digits = len(re.sub(r"\D", "", text))
    # A date range or a salary must not pass for a phone number.
    looks = 8 <= digits <= 15 if text.startswith("+") else not text.isdigit() and 10 <= digits <= 13
    return "[phone hidden]" if looks else text


def mask(text: str) -> str:
    for pattern, label in _PATTERNS:
        text = pattern.sub(label, text)
    return _PHONE.sub(_phone, text)


def _clean_link(raw: str) -> str:
    parts = urlsplit(raw)
    query = [
        (name, value)
        for name, value in parse_qsl(parts.query, keep_blank_values=True)
        if not _SECRET_PARAM.search(name) and mask(name) == name and not re.fullmatch(r"[\w.-]{32,}", value)
    ]
    host = parts.netloc.rpartition("@")[2]
    return mask_link_text(urlunsplit((parts.scheme, host, parts.path, urlencode(query), "")))


def mask_link_text(url: str) -> str:
    # Only emails and profile names: a job's number in the path is not a phone number.
    for pattern, label in _PATTERNS[4:6]:
        url = pattern.sub(label, url)
    return url


def _name_in(resume: str) -> str:
    """A resume usually opens with the person's name."""
    first = next(iter(resume.strip().splitlines()), "").strip()
    words = first.split()
    looks = 2 <= len(words) <= 4 and all(w[0].isupper() and re.fullmatch(r"[^\W\d_][\w'.-]*", w) for w in words)
    return first if looks and not _NOT_A_NAME.search(first) else ""


def _data(message: dict) -> dict:
    """The data a tool answered with, if the message is a tool's answer."""
    if message.get("role") != "tool":
        return {}
    try:
        data = json.loads(message["content"]).get("data")
    except (ValueError, TypeError, AttributeError):
        return {}
    return data if isinstance(data, dict) else {}


def _describe(message: dict, names: list[str]) -> str:
    role = message.get("role")
    content = message.get("content") or ""
    size = f"{len(content):,} characters"
    if role == "assistant":
        asked = [call["function"]["name"] for call in message.get("tool_calls") or []]
        return f"assistant  {'asks for ' + ', '.join(map(str, asked)) if asked else 'final answer, ' + size}"
    data = _data(message)
    if PAGE_TEXT not in data:  # the job is the one thing shown
        return f"{role:<10} {size}"
    lines = [data.get("title", ""), _clean_link(data.get("url", "")), data[PAGE_TEXT]]
    text = "\n".join(line for line in lines if line)
    for name in names:
        text = re.sub(re.escape(name), "[name hidden]", text, flags=re.IGNORECASE)
    return f"{role:<10} the job:\n{mask_link_text(mask(text))}"


def describe(messages: list[dict], history: list[dict] | None = None) -> str:
    """One line for each message. history is where to look for the person's name."""
    resumes = (_data(message).get("resumeText") for message in history or messages)
    names = [name for name in (_name_in(resume) for resume in resumes if isinstance(resume, str)) if name]
    return "\n".join(f"  {_describe(message, names)}" for message in messages)


def where(error: BaseException) -> str:
    """An error's kind and where it happened, without its message, which may quote what was being read."""
    frames = traceback.extract_tb(error.__traceback__)
    steps = [f"  {Path(frame.filename).name}:{frame.lineno} in {frame.name}" for frame in frames]
    return "\n".join([type(error).__name__, *steps])
