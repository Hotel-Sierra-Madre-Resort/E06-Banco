import json
import logging
import logging.config
import re
from pathlib import Path

import pytest

CONFIGURACION = Path(__file__).resolve().parents[3] / "docker" / "logging.json"
LOGGERS_DE_UVICORN = ("uvicorn", "uvicorn.error", "uvicorn.access")


@pytest.fixture
def logging_restaurado():
    loggers = [logging.getLogger()] + [logging.getLogger(n) for n in LOGGERS_DE_UVICORN]
    antes = [(logger, logger.handlers[:], logger.level, logger.propagate) for logger in loggers]
    yield
    for logger, handlers, nivel, propaga in antes:
        logger.handlers[:] = handlers
        logger.setLevel(nivel)
        logger.propagate = propaga


def aplicar_configuracion() -> None:
    logging.config.dictConfig(json.loads(CONFIGURACION.read_text(encoding="utf-8")))


def test_los_errores_de_la_app_salen_con_fecha_nivel_logger_y_traza(logging_restaurado, capsys):
    aplicar_configuracion()

    try:
        raise RuntimeError("fallo de prueba")
    except RuntimeError:
        logging.getLogger("app.servicios.procesador").exception("Error técnico al procesar")

    salida = capsys.readouterr().err
    assert re.search(
        r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\S* ERROR app\.servicios\.procesador: "
        r"Error técnico al procesar$",
        salida,
        re.MULTILINE,
    )
    assert "Traceback" in salida
    assert "RuntimeError: fallo de prueba" in salida


def test_conserva_los_loggers_de_uvicorn_sin_duplicar_lineas(logging_restaurado, capsys):
    aplicar_configuracion()

    logging.getLogger("uvicorn.error").info("Uvicorn running")

    salida = capsys.readouterr().err
    assert salida.count("Uvicorn running") == 1
    assert re.search(r"^\d{4}-\d{2}-\d{2}T\S+ INFO uvicorn\.error: Uvicorn running$", salida, re.M)
