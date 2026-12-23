"""Compare models on the same folds."""

import pandas as pd
from sklearn.model_selection import KFold, cross_val_score


def compare(models, X, y):
    """A DataFrame with model, mae and spread, best first."""
    folds = KFold(5, shuffle=True, random_state=0)
    rows = []
    for name, model in models.items():
        errors = -cross_val_score(model, X, y, cv=folds, scoring="neg_mean_absolute_error")
        rows.append({"model": name, "mae": errors.mean(), "spread": errors.std()})
    return pd.DataFrame(rows, columns=["model", "mae", "spread"]).sort_values("mae").reset_index(drop=True)
