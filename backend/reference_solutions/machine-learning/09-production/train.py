"""Read the data, train the model and save it."""

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import TransformedTargetRegressor, make_column_transformer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, PolynomialFeatures, StandardScaler

FEATURES = ["brand", "fuel", "age_years", "km_driven"]
TARGET = "price_lakh"


def load_cars(path):
    """Read the CSV and remove exact duplicate rows."""
    return pd.read_csv(path).drop_duplicates().reset_index(drop=True)


def _pipeline():
    prepare = make_column_transformer(
        (StandardScaler(), ["age_years", "km_driven"]),
        (OneHotEncoder(handle_unknown="ignore", sparse_output=False), ["brand", "fuel"]),
    )
    # a car loses a share of its value each year, so the logarithm of the price is close to a straight line
    return TransformedTargetRegressor(make_pipeline(prepare, PolynomialFeatures(2), Ridge(alpha=1.0)),
                                      func=np.log1p, inverse_func=np.expm1)


def train_model(cars):
    """Return (model, mae): a pipeline fitted on all the rows, and its error measured on a held-back 20%."""
    X, y = cars[FEATURES], cars[TARGET]
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=0)
    mae = mean_absolute_error(y_test, _pipeline().fit(X_train, y_train).predict(X_test))
    return _pipeline().fit(X, y), float(mae)


def save_bundle(path, model, mae, cars):
    """Save the model with "mae", "columns" and "trained_rows" in one joblib file."""
    joblib.dump({"model": model, "mae": mae, "columns": list(FEATURES), "trained_rows": len(cars)}, path)


if __name__ == "__main__":
    cars = load_cars("data/cars.csv")
    model, mae = train_model(cars)
    save_bundle("cars.joblib", model, mae, cars)
    print(f"Trained on {len(cars)} cars, average error {mae:.2f} lakh")
