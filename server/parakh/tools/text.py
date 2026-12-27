"""Everything is compared in a normalised form: lower case, punctuation turned
into spaces, "+" and "#" kept so that "c++" and "c#" survive."""

import re


def text_norm(text: object) -> str:
    return re.sub(r"[^a-z0-9+#]+", " ", str(text).lower()).strip()


def contains_term(norm_text: str, term: str) -> bool:
    """True when term appears as whole words. Both must be text_norm output."""
    return bool(term) and f" {term} " in f" {norm_text} "


def numbers(text: str) -> set[str]:
    return set(re.findall(r"\d+", text))


def verify_evidence(page_text: str, quote: str) -> str | None:
    """A quote the model gives as evidence must really be in the page text."""
    wanted = text_norm(quote)
    if len(wanted) < 8:
        return "The quote is too short to check. Quote a full phrase from the job text."
    if not contains_term(text_norm(page_text), wanted):
        return "The quote was not found in the job text."
    return None
