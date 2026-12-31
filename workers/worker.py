"""Top-level Celery worker entrypoint referencing backend/app/workers/celery_app.py."""
from pathlib import Path
import sys

BACKEND_PATH = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_PATH) not in sys.path:
    sys.path.insert(0, str(BACKEND_PATH))

from app.workers.celery_app import celery_app, process_guideline_task, run_compliance_pipeline_task  # noqa: E402,F401
