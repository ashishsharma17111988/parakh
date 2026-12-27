"""Indian cities go by more than one name. Add groups as needed."""

from .text import contains_term, text_norm

GROUPS = [
    ["bengaluru", "bangalore"],
    ["gurugram", "gurgaon"],
    ["mumbai", "bombay"],
    ["chennai", "madras"],
    ["kolkata", "calcutta"],
    ["pune", "poona"],
    ["mysuru", "mysore"],
    ["mangaluru", "mangalore"],
    ["kochi", "cochin"],
    ["thiruvananthapuram", "trivandrum"],
    ["kozhikode", "calicut"],
    ["visakhapatnam", "vizag"],
    ["vadodara", "baroda"],
    ["varanasi", "benares"],
    ["prayagraj", "allahabad"],
    ["puducherry", "pondicherry"],
    ["panaji", "panjim"],
    ["delhi", "new delhi"],
]


def _group_of(norm: str) -> str | None:
    return next((group[0] for group in GROUPS if any(contains_term(norm, name) for name in group)), None)


def same_place(a: str, b: str) -> bool:
    first, second = text_norm(a), text_norm(b)
    if not first or not second:
        return False
    if contains_term(first, second) or contains_term(second, first):
        return True
    group = _group_of(first)
    return group is not None and group == _group_of(second)
