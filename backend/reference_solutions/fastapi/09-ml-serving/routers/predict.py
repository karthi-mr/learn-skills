"""Model info and predictions."""

import numpy as np
from config import CLASSES, FEATURES, VERSION
from fastapi import APIRouter, Request
from inference import _predict
from schemas import BatchRequest, IrisFeatures, Prediction

router = APIRouter()


@router.get("/model/info")
def info():
    return {"name": "iris-classifier", "version": VERSION, "features": FEATURES, "classes": CLASSES}


@router.post("/predict", response_model=Prediction)
def predict(features: IrisFeatures, request: Request):
    return _predict(request, np.array([features.row()]))[0]


@router.post("/predict/batch")
def predict_batch(body: BatchRequest, request: Request):
    preds = _predict(request, np.array([i.row() for i in body.items]))
    return {"predictions": preds, "count": len(preds)}


@router.get("/metrics/predictions")
def metrics(request: Request):
    counts = request.app.state.counts
    return {"total_predictions": sum(counts.values()), "by_class": {c: counts.get(c, 0) for c in CLASSES}}
