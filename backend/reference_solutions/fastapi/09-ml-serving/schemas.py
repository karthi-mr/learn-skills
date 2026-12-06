"""Pydantic request / response models."""

from config import FEATURES
from pydantic import BaseModel, Field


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
