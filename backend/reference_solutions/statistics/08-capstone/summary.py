"""Describe the two groups."""


def summarise(df):
    """people, order_rate, mean_spend and median_spend per group."""
    return df.groupby("group").agg(
        people=("ordered", "size"),
        order_rate=("ordered", "mean"),
        mean_spend=("spend", "mean"),
        median_spend=("spend", "median"),
    )
