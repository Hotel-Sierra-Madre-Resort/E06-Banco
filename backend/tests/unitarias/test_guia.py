import re
from decimal import Decimal
from pathlib import Path

from app.semilla import CLIENTES, CLIENTES_DE_LA_DOCENTE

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


def cuentas_de(clientes) -> dict[str, tuple[str, Decimal]]:
    return {
        cuenta.numero_cuenta: (cliente.nombre, cuenta.saldo)
        for cliente in clientes
        for cuenta in cliente.cuentas
    }


def test_la_guia_publica_las_cuentas_de_la_semilla_salvo_las_de_la_docente():
    publicos = [cliente for cliente in CLIENTES if cliente not in CLIENTES_DE_LA_DOCENTE]

    assert cuentas_de_la_guia() == cuentas_de(publicos)


def test_la_guia_no_menciona_las_cuentas_de_la_docente():
    texto = "".join(
        pagina.read_text(encoding="utf-8") for pagina in PAGINAS_DE_CUENTAS.glob("*.md")
    )

    for numero in cuentas_de(CLIENTES_DE_LA_DOCENTE):
        assert numero not in texto


def test_la_guia_publica_no_menciona_la_ventanilla():
    raiz_guia = PAGINAS_DE_CUENTAS.parent
    texto = "".join(
        pagina.read_text(encoding="utf-8") for pagina in raiz_guia.rglob("*.md")
    ).lower()

    for termino in ("ventanilla", "/api/ajustes", "clave_ventanilla"):
        assert termino not in texto
