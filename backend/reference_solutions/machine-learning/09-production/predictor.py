"""Load the saved model once and answer many questions."""

import joblib
import pandas as pd

from validation import check_car


class CarPricer:
    def __init__(self, path):
        bundle = joblib.load(path)
        self.model, self.mae, self.columns = bundle["model"], bundle["mae"], bundle["columns"]

    def price(self, car):
        """{"price_lakh": …, "low": …, "high": …} for one car."""
        row = pd.DataFrame([check_car(car)])[self.columns]
        price = float(self.model.predict(row)[0])
        return {"price_lakh": round(price, 2), "low": round(max(0.0, price - self.mae), 2),
                "high": round(price + self.mae, 2)}

    def price_many(self, cars):
        """One result per car, in order; {"error": message} for a car that fails the check."""
        results = []
        for car in cars:
            try:
                results.append(self.price(car))
            except ValueError as e:
                results.append({"error": str(e)})
        return results
