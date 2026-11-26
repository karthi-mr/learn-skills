import io
from collections import Counter
from contextlib import asynccontextmanager

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sklearn.datasets import load_iris
from sklearn.linear_model import LogisticRegression

FEATURES = ["sepal_length", "sepal_width", "petal_length", "petal_width"]
CLASSES = ["setosa", "versicolor", "virginica"]
VERSION = "1.0.0"


@asynccontextmanager
async def lifespan(app: FastAPI):
    X, y = load_iris(return_X_y=True)
    app.state.model = LogisticRegression(max_iter=1000).fit(X, y)
    app.state.counts = Counter()
    yield


app = FastAPI(title="Iris Prediction Service", lifespan=lifespan)


class IrisFeatures(BaseModel):
    sepal_length: float = Field(gt=0, le=10)
    sepal_width: float = Field(gt=0, le=10)
    petal_length: float = Field(gt=0, le=10)
    petal_width: float = Field(gt=0, le=10)

    def row(self) -> list[float]:
        return [getattr(self, f) for f in FEATURES]


class Prediction(BaseModel):
    prediction: str
    probabilities: dict[str, float]
    model_version: str


class BatchRequest(BaseModel):
    items: list[IrisFeatures] = Field(min_length=1, max_length=100)


def _predict(request: Request, X: np.ndarray) -> list[Prediction]:
    probas = request.app.state.model.predict_proba(X)
    out = []
    for p in probas:
        label = CLASSES[int(p.argmax())]
        request.app.state.counts[label] += 1
        out.append(Prediction(prediction=label, probabilities={c: round(float(v), 4) for c, v in zip(CLASSES, p)}, model_version=VERSION))
    return out


@app.get("/model/info")
def info():
    return {"name": "iris-classifier", "version": VERSION, "features": FEATURES, "classes": CLASSES}


@app.post("/predict", response_model=Prediction)
def predict(features: IrisFeatures, request: Request):
    return _predict(request, np.array([features.row()]))[0]


@app.post("/predict/batch")
def predict_batch(body: BatchRequest, request: Request):
    preds = _predict(request, np.array([i.row() for i in body.items]))
    return {"predictions": preds, "count": len(preds)}


async def _read_csv(file: UploadFile) -> pd.DataFrame:
    try:
        df = pd.read_csv(io.BytesIO(await file.read()))
    except Exception:
        raise HTTPException(400, "Could not parse CSV")
    missing = [c for c in FEATURES if c not in df.columns]
    if missing:
        raise HTTPException(400, f"Missing columns: {missing}")
    return df


@app.post("/datasets/summary")
async def summary(file: UploadFile):
    df = await _read_csv(file)
    return {"rows": int(len(df)), "columns": list(df.columns), "means": {c: float(df[c].mean()) for c in FEATURES}}


@app.post("/datasets/score")
async def score(file: UploadFile, request: Request):
    df = await _read_csv(file)
    probas = request.app.state.model.predict_proba(df[FEATURES].to_numpy())
    df["prediction"] = [CLASSES[int(p.argmax())] for p in probas]
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=scored.csv"})


@app.get("/metrics/predictions")
def metrics(request: Request):
    counts = request.app.state.counts
    return {"total_predictions": sum(counts.values()), "by_class": {c: counts.get(c, 0) for c in CLASSES}}
