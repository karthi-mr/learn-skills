"""Read and clean the deliveries, and add features."""

import pandas as pd

PEAK_HOURS = (12, 13, 19, 20, 21)


def load_deliveries(path):
    """Read the CSV; drop duplicates and rows without a usable target."""
    df = pd.read_csv(path).drop_duplicates()
    return df[df["minutes"] > 0].reset_index(drop=True)


def add_features(df):
    """A copy of df with is_peak (1 or 0)."""
    return df.assign(is_peak=df["hour"].isin(PEAK_HOURS).astype(int))
