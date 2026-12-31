from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.logging import configure_logging, get_logger
from app.database.base import Base
from app.database.session import engine, session_scope
from app.services.seed_data import seed_demo_data_if_empty

settings = get_settings()
configure_logging(settings.log_level)
logger = get_logger(__name__)

limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("grantready_startup", environment=settings.environment)
    Base.metadata.create_all(bind=engine)
    with session_scope() as db:
        seed_demo_data_if_empty(db)
    yield
    logger.info("grantready_shutdown")


app = FastAPI(
    title="GrantReady AI API",
    version="1.0.0",
    description="Enterprise AI-powered grant application preparation and compliance platform.",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    logger.error("unhandled_api_error", error=str(exc))
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please check server logs."},
    )


@app.get("/", tags=["System"])
def root_info():
    return {
        "service": "GrantReady AI API",
        "status": "ok",
        "frontend_url": "http://localhost:5173",
        "api_docs": "/docs",
        "health": "/api/v1/health",
    }


app.include_router(api_router, prefix=settings.api_v1_prefix)
