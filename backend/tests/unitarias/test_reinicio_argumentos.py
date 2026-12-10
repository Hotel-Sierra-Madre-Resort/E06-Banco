import pytest

from app.reinicio import confirmado


def test_sin_confirmar_no_procede():
    assert confirmado([]) is False


def test_con_confirmar_procede():
    assert confirmado(["--confirmar"]) is True


def test_rechaza_opciones_desconocidas():
    with pytest.raises(SystemExit):
        confirmado(["--todo"])
