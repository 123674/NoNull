# Making env : python -m venv .venv
#Activating : .venv\Scripts\activate.bat
#RUn : fastapi dev main.py
from reporter import Reporter
from fastapi import FastAPI
from routes import uploadhandler, websockethandler, downloadhandler
from fastapi.middleware.cors import CORSMiddleware
import os
app = FastAPI()


origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv("FRONTEND_URL", "http://localhost:3000").split(",")
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(uploadhandler.router)
app.include_router(websockethandler.router)
app.include_router(downloadhandler.router)

