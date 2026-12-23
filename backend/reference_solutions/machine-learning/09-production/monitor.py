"""Notice when new data no longer looks like the training data."""

import pandas as pd


def drift_report(reference, current):
    """A number for each column: how far it has moved (see the brief)."""
    report = {}
    for column in reference.columns:
        old, new = reference[column], current[column]
        if pd.api.types.is_numeric_dtype(old):
            moved = abs(new.mean() - old.mean()) / old.std()
        else:
            moved = (~new.isin(old)).mean()
        report[column] = round(float(moved), 2)
    return report


def drifted(report, limit=0.3):
    """The columns above the limit, sorted by name."""
    return sorted(column for column, moved in report.items() if moved > limit)
