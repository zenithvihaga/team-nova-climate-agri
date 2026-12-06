"""Untrusted image upload validation. Images are processed in memory and never stored."""

from fastapi import UploadFile

from .config import settings

_READ_CHUNK = 64 * 1024


class UploadRejected(ValueError):
    pass


def sniff_image_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


async def read_image(upload: UploadFile) -> tuple[bytes, str]:
    """Read at most MAX_UPLOAD_BYTES and accept only JPEG/PNG/WEBP by magic bytes."""
    limit = settings.max_upload_bytes
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(_READ_CHUNK)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            raise UploadRejected(f"Image exceeds the {limit // (1024 * 1024) or 1} MB limit")
        chunks.append(chunk)
    data = b"".join(chunks)
    if len(data) < 16:
        raise UploadRejected("Image file is empty or truncated")
    mime = sniff_image_type(data)
    if mime is None:
        raise UploadRejected("Only JPEG, PNG or WEBP images are accepted")
    return data, mime
