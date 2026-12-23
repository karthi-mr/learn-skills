"""Estimates and promises for the app, and a report for the company."""

import math

import pandas as pd

from data import add_features

RAW = ["distance_km", "items", "hour", "weather", "vehicle"]


class DeliveryEstimator:
    def __init__(self, model, test_mae):
        self.model, self.test_mae = model, test_mae

    def _minutes(self, order):
        row = pd.DataFrame([order]).reindex(columns=RAW)
        return float(self.model.predict(add_features(row))[0])

    def estimate(self, order):
        """Minutes for one order, rounded to 1 decimal."""
        return round(self._minutes(order), 1)

    def promise(self, order):
        """What to tell the customer: estimate + test_mae, rounded up to a multiple of 5."""
        total = round(self._minutes(order) + self.test_mae, 6)      # 32.5 + 2.5 is 35, not 35.0000001
        return math.ceil(total / 5) * 5


def write_report(path, table, test_mae):
    """A short Markdown report built from the comparison table and the test error."""
    best = table.iloc[0]
    baseline = table.loc[table["model"] == "baseline", "mae"].iloc[0]
    text = f"""# Delivery times: recommendation

Show customers an estimate from the **{best['model']}** model instead of a fixed time. On deliveries it had never seen,
the estimate was off by {test_mae:.1f} minutes on average. Always giving the average time is off by {baseline:.1f} minutes.

## Limits

- Rare conditions such as fog have few examples, so estimates are rougher there.
- The model knows only the vehicles, distances and weather in the training data.
- Compare estimates with real times every month, and retrain when the error grows.
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
