#!/bin/sh
set -e

# Las migraciones las aplica el servicio migraciones antes de que arranque la API.
# uvicorn toma FORWARDED_ALLOW_IPS del entorno.
exec uvicorn --factory app.main:crear_app \
    --host 0.0.0.0 --port 8000 \
    --proxy-headers --no-server-header \
    --timeout-graceful-shutdown 5 \
    --log-config docker/logging.json
