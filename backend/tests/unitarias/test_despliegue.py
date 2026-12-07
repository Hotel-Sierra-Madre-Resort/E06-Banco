from pathlib import Path

SCRIPT_DE_DESPLIEGUE = Path(__file__).resolve().parents[3] / "docker" / "desplegar.sh"


def numero_de_linea(lineas: list[str], fragmento: str) -> int:
    return next(i for i, linea in enumerate(lineas) if fragmento in linea)


def test_la_semilla_corre_antes_de_levantar_la_api_nueva():
    lineas = SCRIPT_DE_DESPLIEGUE.read_text(encoding="utf-8").splitlines()

    migraciones = numero_de_linea(lineas, "$COMPOSE run --rm migraciones")
    semilla = numero_de_linea(lineas, "python -m app.semilla")
    levantar_api = numero_de_linea(lineas, "$COMPOSE up -d")

    assert migraciones < semilla < levantar_api
