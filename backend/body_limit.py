"""Reject oversized request bodies before they are buffered or parsed.

Without this, Starlette reads a whole JSON body into memory and spools a whole
multipart upload to disk before any field or image limit is checked. The declared
Content-Length is checked first; the stream is also counted, because chunked
requests declare nothing.
"""

from __future__ import annotations

from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .envelope import error

# Far above any JSON or urlencoded request this API accepts.
MAX_PLAIN_BODY_BYTES = 64 * 1024
# Room for the other form fields and the multipart framing around one image.
MULTIPART_OVERHEAD_BYTES = 256 * 1024

TOO_LARGE = {"code": "PAYLOAD_TOO_LARGE", "message": "Request body is too large"}


class BodySizeLimit:
    def __init__(self, app: ASGIApp, *, max_upload_bytes: int) -> None:
        self.app = app
        self.max_multipart_bytes = max_upload_bytes + MULTIPART_OVERHEAD_BYTES

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers") or [])
        content_type = headers.get(b"content-type", b"").lower()
        limit = (self.max_multipart_bytes if content_type.startswith(b"multipart/form-data")
                 else MAX_PLAIN_BODY_BYTES)

        declared = headers.get(b"content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            response = JSONResponse(status_code=413, content=error(**TOO_LARGE))
            await response(scope, receive, send)
            return

        received = 0

        async def counting_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    # An HTTPException passes through body parsing to the app's handler.
                    raise HTTPException(status_code=413, detail=TOO_LARGE)
            return message

        await self.app(scope, counting_receive, send)
