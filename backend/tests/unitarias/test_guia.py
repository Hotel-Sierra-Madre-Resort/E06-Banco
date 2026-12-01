import re
from decimal import Decimal
from pathlib import Path

from app.semilla import CLIENTES

PAGINAS_DE_CUENTAS = Path(__file__).resolve().parents[3] / "guia" / "cuentas"
FILA_DE_CUENTA = re.compile(r"^\| `([0-9]{10})` \|(.+)\|$", re.MULTILINE)


def cuentas_de_la_guia() -> dict[str, tuple[str, Decimal]]:
    cuentas = {}
    for pagina in PAGINAS_DE_CUENTAS.glob("*.md"):
        for numero, resto in FILA_DE_CUENTA.findall(pagina.read_text(encoding="utf-8")):
            celdas = [celda.strip() for celda in resto.split("|")]
            assert numero not in cuentas, f"{numero} aparece dos veces en la guía"
            cuentas[numero] = (celdas[1], Decimal(celdas[-1].replace(",", "")))
    return cuentas


def cuentas_de_la_semilla() -> dict[str, tuple[str, Decimal]]:
    return {
        cuenta.numero_cuenta: (cliente.nombre, cuenta.saldo)
        for cliente in CLIENTES
        for cuenta in cliente.cuentas
    }


def test_la_guia_publica_las_cuentas_titulares_y_saldos_de_la_semilla():
    assert cuentas_de_la_guia() == cuentas_de_la_semilla()
