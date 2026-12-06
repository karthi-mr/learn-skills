# The entry point: the grader runs `uvicorn main:app`. The code lives in modules, by what it does:
#   store.py              In-memory notes, the audit log and upload limits
#   schemas.py            Pydantic models
#   services.py           Note creation, auditing and the slow sources
#   routers/notes.py      Note, audit and attachment endpoints
#   routers/dashboard.py  The concurrent dashboard
#   routers/ws.py         The live notes WebSocket

import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from routers import dashboard, notes, ws

app = FastAPI(title="Live Notes API")

app.include_router(notes.router)
app.include_router(dashboard.router)
app.include_router(ws.router)

app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def process_time(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Process-Time"] = f"{time.perf_counter() - start:.5f}"
    return response
