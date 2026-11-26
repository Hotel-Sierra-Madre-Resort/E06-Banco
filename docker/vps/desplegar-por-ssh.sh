#!/bin/sh
# Comando forzado de la clave SSH del pipeline (authorized_keys: command="...",restrict).
# Se instala fuera del repo, en ~/.local/bin/desplegar-e06-banco, para que un commit de main
# no pueda cambiar estas reglas antes de verificarse. El workflow solo envía el SHA.
set -eu

REPO=/opt/E06-Banco
FIRMANTES="$HOME/.config/e06-banco/firmantes_permitidos"
SHA="${SSH_ORIGINAL_COMMAND:-}"

rechazar() {
    echo "Despliegue rechazado: $1" >&2
    exit 1
}

# Con case y no con grep: grep compara línea por línea y dejaría pasar "SHA\ncomando".
case "$SHA" in
    "" | *[!0-9a-f]*) rechazar "se esperaba un SHA de 40 caracteres hexadecimales" ;;
esac
[ "${#SHA}" -eq 40 ] || rechazar "se esperaba un SHA de 40 caracteres hexadecimales"

cd "$REPO"
git fetch --quiet origin
git merge-base --is-ancestor "$SHA" origin/main || rechazar "$SHA no está en main"
# Solo se despliegan commits firmados con una clave de la lista, que vive fuera del repo.
git -c gpg.ssh.allowedSignersFile="$FIRMANTES" verify-commit "$SHA" 2>/dev/null \
    || rechazar "$SHA no está firmado por un firmante permitido"

git checkout --quiet --detach "$SHA"
exec sh docker/desplegar.sh
