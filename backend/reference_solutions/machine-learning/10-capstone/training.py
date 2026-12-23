"""Train the chosen model and test it once."""

from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split

from data import add_features, load_deliveries
from evaluation import compare
from models import candidates


def train_final(df):
    """Return (model, test_mae)."""
    table = add_features(df)
    X_train, X_test, y_train, y_test = train_test_split(
        table.drop(columns="minutes"), table["minutes"], test_size=0.2, random_state=0)
    model = candidates()["products"].fit(X_train, y_train)
    return model, float(mean_absolute_error(y_test, model.predict(X_test)))


if __name__ == "__main__":
    deliveries = load_deliveries("data/deliveries.csv")
    table = add_features(deliveries)
    print(compare(candidates(), table.drop(columns="minutes"), table["minutes"]))
    model, test_mae = train_final(deliveries)
    print(f"test error: {test_mae:.2f} minutes")
