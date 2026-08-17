import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import os

from app.api.endpoints import router as api_router
from app.database.seed import seed_db

app = FastAPI(
    title="AI-Based Healthcare Assistant Vending Machine API",
    description="Backend API for managing clinical requests, prescriptions, payment simulation, and dispensing simulation.",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def startup_event():
    seed_db()

@app.get("/")
def read_root():
    return {
        "message": "AI Healthcare Assistant Vending Machine API is running.",
        "documentation": "/docs"
    }

app.include_router(api_router, prefix="/api")

if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
