"""Operations Toolkit — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   metrics.py             Latency metrics: percentiles, summaries
#   slo.py                 SLOs: burn rates, paging, error budgets
#   feature_flags.py       Feature flags and gradual roll-outs
#   canary.py              Canary analysis
#   redaction.py           Redacting secrets from logs
#   rbac.py                Role-based access control

from metrics import percentile, summarize
from slo import burn_rate, should_page, error_budget_remaining
from feature_flags import rollout_bucket, is_enabled
from canary import canary_verdict
from redaction import _EMAIL, _CARD, _BEARER, _PASSWORD, _mask_card, redact
from rbac import Rbac

__all__ = [
    "percentile",
    "summarize",
    "burn_rate",
    "should_page",
    "error_budget_remaining",
    "rollout_bucket",
    "is_enabled",
    "canary_verdict",
    "_EMAIL",
    "_CARD",
    "_BEARER",
    "_PASSWORD",
    "_mask_card",
    "redact",
    "Rbac",
]
