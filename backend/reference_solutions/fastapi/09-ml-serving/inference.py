"""Running the model and reading CSV uploads."""

import io

import numpy as np
import pandas as pd
from config import CLASSES, FEATURES, VERSION
from fastapi import HTTPException, Request, UploadFile
from schemas import Prediction


def _predict(request: Request, X: np.ndarray) -> list[Prediction]:
    probas = request.app.state.model.predict_proba(X)
    out = []
    for p in probas:
        label = CLASSES[int(p.argmax())]
        request.app.state.counts[label] += 1
        out.append(Prediction(prediction=label, probabilities={c: round(float(v), 4) for c, v in zip(CLASSES, p)}, model_version=VERSION))
    return out


async def _read_csv(file: UploadFile) -> pd.DataFrame:
    try:
        df = pd.read_csv(io.BytesIO(await file.read()))
    except Exception:
        raise HTTPException(400, "Could not parse CSV")
    missing = [c for c in FEATURES if c not in df.columns]
    if missing:
        raise HTTPException(400, f"Missing columns: {missing}")
    return df
