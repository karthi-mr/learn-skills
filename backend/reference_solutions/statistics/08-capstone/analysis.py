"""Measure the effects: always discount minus control."""

import numpy as np
import pandas as pd
from scipy import stats


def _split(df, column):
    return tuple(df.loc[df["group"] == g, column].to_numpy(dtype=float) for g in ("control", "discount"))


def order_effect(df):
    """{"diff", "low", "high", "p"} for the share who ordered."""
    control, discount = _split(df, "ordered")
    a, b = control.mean(), discount.mean()
    diff = b - a
    se = np.sqrt(a * (1 - a) / len(control) + b * (1 - b) / len(discount))
    pooled = np.concatenate([control, discount]).mean()
    se0 = np.sqrt(pooled * (1 - pooled) * (1 / len(control) + 1 / len(discount)))
    return {
        "diff": float(diff),
        "low": float(diff - 1.96 * se),
        "high": float(diff + 1.96 * se),
        "p": float(2 * stats.norm.sf(abs(diff) / se0)),
    }


def spend_effect(df, seed=0):
    """{"diff", "low", "high"} for spend per person, by bootstrap."""
    control, discount = _split(df, "spend")
    rng = np.random.default_rng(seed)
    diffs = rng.choice(discount, (5000, len(discount))).mean(axis=1) - rng.choice(control, (5000, len(control))).mean(axis=1)
    low, high = np.percentile(diffs, [2.5, 97.5])
    return {"diff": float(discount.mean() - control.mean()), "low": float(low), "high": float(high)}


def _holm(p_values):
    p = np.asarray(p_values, dtype=float)
    order, m = np.argsort(p), len(p)
    adjusted = np.empty(m)
    adjusted[order] = np.minimum(np.maximum.accumulate(p[order] * (m - np.arange(m))), 1)
    return adjusted


def city_effects(df):
    """city, diff and p (Holm) for each city."""
    rows = []
    for city, part in df.groupby("city"):
        control, discount = _split(part, "spend")
        p = stats.ttest_ind(discount, control, equal_var=False).pvalue
        rows.append({"city": city, "diff": discount.mean() - control.mean(), "p": p})
    result = pd.DataFrame(rows)
    result["p"] = _holm(result["p"])
    return result
