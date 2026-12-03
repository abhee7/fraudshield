# FraudShield API image. Artifacts are produced offline (python -m ml.train) and mounted at
# /app/artifacts (read-only); the SQLite DB lives in /app/data (named volume in docker-compose).
# Same Python minor version as the training environment (pickled sklearn/xgboost objects).
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FRAUDSHIELD_DB_PATH=/app/data/fraudshield.db \
    FRAUDSHIELD_ARTIFACTS_DIR=/app/artifacts

# libgomp1 is required by the xgboost / scikit-learn wheels (OpenMP).
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app ./app
COPY ml ./ml

RUN useradd --create-home --uid 10001 fraudshield \
    && mkdir -p /app/data /app/artifacts \
    && chown -R fraudshield:fraudshield /app/data

USER fraudshield

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)" || exit 1

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
