"""Pydantic models."""

from pydantic import BaseModel, Field


class PriceUpdate(BaseModel):
    price: float = Field(gt=0)
