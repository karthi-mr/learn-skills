"""The candidate models."""

from sklearn.compose import make_column_transformer
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, PolynomialFeatures, StandardScaler

NUMERIC = ["distance_km", "items", "hour", "is_peak"]
CATEGORICAL = ["weather", "vehicle"]


def _prepare():
    return make_column_transformer(
        (make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), NUMERIC),
        (make_pipeline(SimpleImputer(strategy="constant", fill_value="unknown"),
                       OneHotEncoder(handle_unknown="ignore", sparse_output=False)), CATEGORICAL),
    )


def candidates():
    """At least 3 unfitted models by name, one of them "baseline"."""
    return {
        "baseline": DummyRegressor(),
        "linear": make_pipeline(_prepare(), Ridge()),
        "products": make_pipeline(_prepare(), PolynomialFeatures(2, interaction_only=True), Ridge()),
        "forest": make_pipeline(_prepare(), RandomForestRegressor(60, random_state=0)),
    }
