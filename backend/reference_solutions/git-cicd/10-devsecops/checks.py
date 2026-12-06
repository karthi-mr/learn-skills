"""Building blocks for the rules: the patterns they look for, and small workflow readers."""

import re

SHA_RE = re.compile(r"^[0-9a-f]{40}$")
EXPR_RE = re.compile(r"\$\{\{(.*?)\}\}", re.S)
UNTRUSTED_RE = re.compile(
    r"github\.head_ref\b"
    r"|github\.event\.(issue|pull_request|comment|review|review_comment|discussion)\.(title|body)\b"
    r"|github\.event\.pull_request\.head\.(ref|label)\b"
    r"|github\.event\.head_commit\.message\b"
    r"|github\.event\.commits\b.*\bmessage\b"
)
SECRET_RE = re.compile(r"\bsecrets\.")
CURL_PIPE_RE = re.compile(r"\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba)?sh\b")
PR_HEAD_RE = re.compile(r"github\.event\.pull_request\.head|github\.head_ref")


def triggers(wf: dict) -> set[str]:
    on = wf.get("on", wf.get(True))
    if isinstance(on, str):
        return {on}
    if isinstance(on, (list, dict)):
        return set(on)
    return set()


def is_unpinned(uses: str) -> bool:
    if uses.startswith(("./", "docker://")) or "@" not in uses:
        return False
    return not SHA_RE.match(uses.rsplit("@", 1)[1])


def expressions(text: str) -> list[str]:
    return EXPR_RE.findall(text)
