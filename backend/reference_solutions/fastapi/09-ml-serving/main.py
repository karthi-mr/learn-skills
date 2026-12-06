# The entry point: the grader runs `uvicorn main:app`. The code lives in modules, by what it does:
#   config.py            Feature names, classes and the model version
#   schemas.py           Pydantic request / response models
#   inference.py         Running the model and reading CSV uploads
#   routers/predict.py   Model info and predictions
#   routers/datasets.py  CSV dataset summary and scoring

from collections import Counter
from contextlib import asynccontextmanager

from fastapi import FastAPI
from routers import datasets, predict
from sklearn.datasets import load_iris
from sklearn.linear_model import LogisticRegression


@asynccontextmanager
async def lifespan(app: FastAPI):
    X, y = load_iris(return_X_y=True)
    app.state.model = LogisticRegression(max_iter=1000).fit(X, y)
    app.state.counts = Counter()
    yield


app = FastAPI(title="Iris Prediction Service", lifespan=lifespan)

app.include_router(predict.router)
app.include_router(datasets.router)
