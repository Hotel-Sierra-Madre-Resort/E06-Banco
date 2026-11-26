#!/bin/sh
set -e

# psql sustituye :'clave' con las comillas correctas; la clave nunca pasa por el shell.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v clave="$POSTGRES_APP_PASSWORD" <<'SQL'
CREATE ROLE banco_app LOGIN PASSWORD :'clave';
SQL
