# Build for linux/amd64
# Stage 1 (builder): installs the Python packages. This is the only stage that sees
# server/certs, so a developer behind NetFree can build. Nothing from it reaches the
# final image.
FROM python:3.11-slim AS builder

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Local development only: *.crt files in server/certs (an empty folder is fine).
COPY certs/ /usr/local/share/ca-certificates/extra/
RUN update-ca-certificates
ENV REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt

# Optional, for networks that still fail: --build-arg PIP_EXTRA_ARGS="--trusted-host pypi.org ..."
ARG PIP_EXTRA_ARGS=""
COPY requirements.txt .
RUN pip install --no-cache-dir ${PIP_EXTRA_ARGS} --prefix=/install -r requirements.txt

# Stage 2 (final): clean image, no certificates, no build tools.
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

# curl is needed for the compose healthcheck.
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /install /usr/local

# Explicit copies (not "COPY .") so server/certs can never end up in the image.
COPY __init__.py /app/server/__init__.py
COPY app/ /app/server/app/

EXPOSE 8000
CMD ["uvicorn", "server.app.main:app", "--host", "0.0.0.0", "--port", "8000"]