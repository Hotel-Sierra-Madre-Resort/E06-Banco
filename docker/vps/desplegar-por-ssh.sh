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

mkdir -p "$HOME/.cache"
exec 9>"$HOME/.cache/e06-banco-despliegue.lock"
flock -n 9 || rechazar "ya hay un despliegue en curso"

cd "$REPO"
# Solo la rama, sin tags, y comparando contra la ref completa: un tag llamado "origin/main"
# tendría prioridad sobre la rama remota si se usara el nombre corto.
git fetch --quiet --no-tags origin +refs/heads/main:refs/remotes/origin/main
git merge-base --is-ancestor "$SHA" refs/remotes/origin/main || rechazar "$SHA no está en main"

# Solo firmas SSH de la lista, que vive fuera del repo; nada de llaveros GPG o X.509 del VPS.
git cat-file commit "$SHA" | grep -q '^gpgsig -----BEGIN SSH SIGNATURE-----' \
    || rechazar "$SHA no tiene una firma SSH"
git -c gpg.ssh.allowedSignersFile="$FIRMANTES" \
    -c gpg.openpgp.program=false -c gpg.x509.program=false \
    verify-commit "$SHA" 2>/dev/null \
    || rechazar "$SHA no está firmado por un firmante permitido"

git checkout --quiet --detach "$SHA"
exec sh docker/desplegar.sh
