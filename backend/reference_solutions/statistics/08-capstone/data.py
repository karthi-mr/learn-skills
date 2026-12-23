"""Read, clean and check the trial."""

import pandas as pd
from scipy import stats

GROUPS = ("control", "discount")


def load_trial(path):
    """Read the CSV and return clean rows."""
    df = pd.read_csv(path)
    df["group"] = df["group"].str.strip().str.lower()
    df = df[df["group"].isin(GROUPS)].copy()
    df["spend"] = df["spend"].fillna(0)
    return df.drop_duplicates().reset_index(drop=True)


def check_trial(df):
    """{"split_p": …, "before_p": …}"""
    control, discount = (df.loc[df["group"] == g, "orders_before"] for g in GROUPS)
    return {
        "split_p": float(stats.chisquare([len(control), len(discount)]).pvalue),
        "before_p": float(stats.ttest_ind(control, discount, equal_var=False).pvalue),
    }
