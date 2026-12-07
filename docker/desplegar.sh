#!/bin/sh
# Despliega el commit que ya está en el checkout de /opt/E06-Banco. Lo ejecuta el workflow
# Despliegue por SSH; también sirve a mano para diagnosticar. Repetirlo no cambia nada.
set -eu

COMPOSE="docker compose -f compose.yaml -f compose.prod.yaml"
URL_INTERNA="${URL_INTERNA:-http://127.0.0.1:8090/openapi.json}"
URL_PUBLICA="${URL_PUBLICA:-https://banco-smr.kodicx.dev/openapi.json}"

esperar() {
    for _ in $(seq 1 30); do
        if curl -fs -o /dev/null "$1"; then
            return 0
        fi
        sleep 2
    done
    echo "No respondió en 60 s: $1" >&2
    return 1
}

# Primero las migraciones, con la versión anterior todavía atendiendo: si fallan (por ejemplo,
# al volver a un commit que no conoce el esquema actual), no se toca lo que está corriendo.
$COMPOSE build
$COMPOSE run --rm migraciones
# La semilla va antes que la API nueva: es la que oculta cuentas que una columna nueva
# dejaría visibles por defecto, y si falla, sigue atendiendo la versión anterior.
$COMPOSE run --rm migraciones python -m app.semilla

$COMPOSE up -d --remove-orphans
# nginx monta archivos sueltos: después de un checkout, solo un contenedor nuevo ve los nuevos.
$COMPOSE up -d --no-deps --force-recreate nginx

esperar "$URL_INTERNA"
esperar "$URL_PUBLICA"
echo "Desplegado $(git rev-parse --short HEAD)"
