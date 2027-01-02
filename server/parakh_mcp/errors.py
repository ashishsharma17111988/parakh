"""Every refusal the server gives has the same shape, so a model can read it
and know what to do next:

    {"ok": false, "code": "...", "message": "...", "next_step": "...", "retryable": false}

The codes are the contract. Tests and the agent match on them, never on the
wording."""

import json
from dataclasses import asdict, dataclass
from typing import NoReturn

from fastmcp.exceptions import ToolError

INVALID_INPUT = "invalid_input"
FORBIDDEN_ROLE = "forbidden_role"
APPROVAL_DECLINED = "approval_declined"
NOT_FOUND = "not_found"
VERSION_CONFLICT = "version_conflict"
UPSTREAM_TIMEOUT = "upstream_timeout"
UPSTREAM_ERROR = "upstream_error"
RATE_LIMITED = "rate_limited"
SEARCH_NOT_CONFIGURED = "search_not_configured"
TOO_LARGE = "too_large"
NO_REPORTS_FOUND = "no_reports_found"
UNKNOWN_TOOL = "unknown_tool"
INTERNAL = "internal_error"


@dataclass(frozen=True)
class Failure:
    code: str
    message: str
    next_step: str
    retryable: bool = False

    def envelope(self) -> dict:
        return {"ok": False, **asdict(self)}


class PrepError(ToolError):
    """A refusal. Its text is the envelope, so MCP passes it to the model as it is."""

    def __init__(self, failure: Failure) -> None:
        super().__init__(json.dumps(failure.envelope()))
        self.failure = failure


def refuse(code: str, message: str, next_step: str, *, retryable: bool = False) -> NoReturn:
    raise PrepError(Failure(code, message, next_step, retryable))
