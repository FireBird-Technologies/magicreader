"""Where generated videos live: Cloudflare R2 when configured, otherwise local media.

R2 is S3-compatible, so this uses boto3 against
https://<account id>.r2.cloudflarestorage.com. Objects are served from R2_PUBLIC_URL
(the bucket's public r2.dev address or a custom domain connected to the bucket).
"""

import asyncio
import uuid
from functools import lru_cache
from pathlib import Path

import httpx

from ..config import settings


def r2_enabled() -> bool:
    return all([settings.r2_account_id, settings.r2_access_key_id, settings.r2_secret_access_key,
                settings.r2_bucket, settings.r2_public_url])


@lru_cache(maxsize=1)
def _client():
    import boto3

    return boto3.client(
        "s3",
        endpoint_url=f"https://{settings.r2_account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=settings.r2_access_key_id,
        aws_secret_access_key=settings.r2_secret_access_key,
        region_name="auto",
    )


async def save_video(data: bytes, folder: str = "videos", filename: str | None = None) -> str:
    """Stores an mp4 and returns the URL it is served from."""
    name = filename or f"{uuid.uuid4().hex}.mp4"
    if r2_enabled():
        key = f"{folder}/{name}"
        await asyncio.to_thread(
            _client().put_object, Bucket=settings.r2_bucket, Key=key, Body=data, ContentType="video/mp4",
            CacheControl="public, max-age=31536000, immutable",
        )
        return f"{settings.r2_public_url.rstrip('/')}/{key}"
    local = Path(settings.media_dir) / folder
    local.mkdir(parents=True, exist_ok=True)
    (local / name).write_bytes(data)
    return f"/media/{folder}/{name}"


async def read_media(url: str) -> bytes:
    """Bytes of a stored file, whether it is in local media or at a remote URL (R2)."""
    if url.startswith("/media/"):
        return (Path(settings.media_dir) / url.removeprefix("/media/")).read_bytes()
    async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
        r = await client.get(url)
        r.raise_for_status()
        return r.content
