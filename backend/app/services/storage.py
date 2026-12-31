from pathlib import Path
import uuid
import httpx

from app.core.config import get_settings
from app.core.logging import get_logger
from app.core.security import generate_signed_download_token

logger = get_logger(__name__)


class StorageService:
    """
    Private file storage supporting Supabase Storage (production) and local private disk storage
    with HMAC-signed time-limited download tokens (local development & testing).
    """

    def __init__(self) -> None:
        self.settings = get_settings()

    def _local_path(self, object_key: str) -> Path:
        base = Path(self.settings.local_storage_directory).resolve()
        target = (base / object_key).resolve()
        if base not in target.parents and target != base:
            raise ValueError("Invalid storage object path.")
        return target

    def save_bytes(
        self,
        *,
        folder: str,
        filename: str,
        content: bytes,
        mime_type: str,
    ) -> str:
        object_key = f"{folder.strip('/')}/{uuid.uuid4().hex}_{filename}"
        if self.settings.is_supabase_storage_configured:
            url = (
                f"{self.settings.supabase_url.rstrip('/')}/storage/v1/object/"
                f"{self.settings.supabase_storage_bucket}/{object_key}"
            )
            headers = {
                "Authorization": f"Bearer {self.settings.supabase_service_role_key}",
                "apikey": self.settings.supabase_service_role_key,
                "Content-Type": mime_type,
                "x-upsert": "false",
            }
            with httpx.Client(timeout=30.0) as client:
                resp = client.post(url, headers=headers, content=content)
                if resp.status_code not in (200, 201):
                    logger.error("supabase_storage_upload_failed", status=resp.status_code, body=resp.text)
                    raise RuntimeError(f"Supabase Storage upload failed ({resp.status_code}).")
            return f"supabase://{self.settings.supabase_storage_bucket}/{object_key}"

        local_file = self._local_path(object_key)
        local_file.parent.mkdir(parents=True, exist_ok=True)
        local_file.write_bytes(content)
        return f"local://{object_key}"

    def read_bytes(self, storage_path: str) -> bytes:
        if storage_path.startswith("supabase://"):
            rest = storage_path.removeprefix("supabase://")
            bucket, object_key = rest.split("/", 1)
            url = f"{self.settings.supabase_url.rstrip('/')}/storage/v1/object/{bucket}/{object_key}"
            headers = {
                "Authorization": f"Bearer {self.settings.supabase_service_role_key}",
                "apikey": self.settings.supabase_service_role_key,
            }
            with httpx.Client(timeout=30.0) as client:
                resp = client.get(url, headers=headers)
                resp.raise_for_status()
                return resp.content

        object_key = storage_path.removeprefix("local://")
        local_file = self._local_path(object_key)
        if not local_file.exists():
            raise FileNotFoundError(f"Stored object not found: {object_key}")
        return local_file.read_bytes()

    def create_signed_download_url(
        self,
        storage_path: str,
        *,
        expires_in: int = 300,
        api_base_url: str = "",
    ) -> str:
        if storage_path.startswith("supabase://"):
            rest = storage_path.removeprefix("supabase://")
            bucket, object_key = rest.split("/", 1)
            url = (
                f"{self.settings.supabase_url.rstrip('/')}/storage/v1/object/sign/"
                f"{bucket}/{object_key}"
            )
            headers = {
                "Authorization": f"Bearer {self.settings.supabase_service_role_key}",
                "apikey": self.settings.supabase_service_role_key,
            }
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(url, headers=headers, json={"expiresIn": expires_in})
                resp.raise_for_status()
                signed_path = resp.json().get("signedURL", "")
                if signed_path.startswith("http"):
                    return signed_path
                return f"{self.settings.supabase_url.rstrip('/')}/storage/v1{signed_path}"

        sig, exp = generate_signed_download_token(storage_path, expires_in=expires_in)
        from urllib.parse import quote
        prefix = api_base_url.rstrip("/")
        return f"{prefix}/api/v1/documents/download?path={quote(storage_path, safe='')}&sig={sig}&exp={exp}"

    def delete_object(self, storage_path: str) -> None:
        if storage_path.startswith("supabase://"):
            rest = storage_path.removeprefix("supabase://")
            bucket, object_key = rest.split("/", 1)
            url = f"{self.settings.supabase_url.rstrip('/')}/storage/v1/object/{bucket}/{object_key}"
            headers = {
                "Authorization": f"Bearer {self.settings.supabase_service_role_key}",
                "apikey": self.settings.supabase_service_role_key,
            }
            with httpx.Client(timeout=15.0) as client:
                client.delete(url, headers=headers)
            return
        object_key = storage_path.removeprefix("local://")
        local_file = self._local_path(object_key)
        if local_file.exists():
            local_file.unlink()
