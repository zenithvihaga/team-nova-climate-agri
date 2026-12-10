# Team Nova backend API for Cloud Run. Build context is the repository root.
#
# Safe by default: recorded AI results only, SMS dry run, demo identities off,
# forwarding headers not trusted. Deployment-specific values (JWT_SECRET,
# CORS_ORIGINS, DEMO_MODE, TRUST_PROXY_HEADERS) are supplied at deploy time.
# See backend/docs/DEPLOYMENT.md.
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
# The test runner stays out of the runtime image.
RUN grep -v '^pytest' backend/requirements.txt > /tmp/runtime.txt \
    && pip install -r /tmp/runtime.txt \
    && rm /tmp/runtime.txt

# nova_ai is copied rather than pip-installed: its recorded cache files are not
# declared as package data, so a non-editable install would leave them out.
COPY backend/ backend/
COPY ai/nova_ai/ ai/nova_ai/
COPY data/ data/

RUN useradd --create-home --uid 10001 nova \
    && mkdir -p /app/var \
    && chown nova:nova /app/var
USER nova

# Set TRUST_PROXY_HEADERS=1 only behind the single Cloud Run proxy: a client of a
# directly exposed container could otherwise choose its own rate-limit key.
ENV NOVA_SKIP_DOTENV=1 \
    NOVA_DATA_DIR=/app/data \
    NOVA_AI_PATH=/app/ai \
    DB_PATH=/app/var/nova.db \
    AI_MODE=cache \
    DEMO_MODE=0 \
    SMS_DRY_RUN=1 \
    SMS_REAL_SEND_APPROVED=0 \
    TRUST_PROXY_HEADERS=0 \
    AUTO_ALERTS_ENABLED=0 \
    PORT=8080

EXPOSE 8080

# For local `docker run`; Cloud Run uses its own probes (backend/docs/DEPLOYMENT.md).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["python", "-c", "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ['PORT'], timeout=4)"]

# Demo accounts are seeded only when DEMO_MODE=1 (seed-demo is idempotent).
# One worker: rate limits, caches and AI admission control are in-process.
CMD ["sh", "-c", "if [ \"$DEMO_MODE\" = \"1\" ]; then python -m backend.manage seed-demo || exit 1; fi; exec uvicorn backend.main:app --host 0.0.0.0 --port \"$PORT\" --workers 1"]
