"""CSV dataset summary and scoring."""

import io

from config import CLASSES, FEATURES
from fastapi import APIRouter, Request, UploadFile
from fastapi.responses import StreamingResponse
from inference import _read_csv

router = APIRouter()


@router.post("/datasets/summary")
async def summary(file: UploadFile):
    df = await _read_csv(file)
    return {"rows": int(len(df)), "columns": list(df.columns), "means": {c: float(df[c].mean()) for c in FEATURES}}


@router.post("/datasets/score")
async def score(file: UploadFile, request: Request):
    df = await _read_csv(file)
    probas = request.app.state.model.predict_proba(df[FEATURES].to_numpy())
    df["prediction"] = [CLASSES[int(p.argmax())] for p in probas]
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=scored.csv"})
