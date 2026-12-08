import logging
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    ZONA_HORARIA,
    CodigoRechazo,
    Estatus,
    OrigenTransaccion,
    TipoMovimiento,
    TipoOperacion,
    folio_del_banco,
)
from app.modelos import Movimiento, Transaccion
from app.repositorios.cuentas import RepositorioCuentas
from app.repositorios.transacciones import (
    FolioSolicitudRepetido,
    RepositorioTransacciones,
    TransaccionDetallada,
)
from app.servicios.reglas import (
    SolicitudValidada,
    evaluar_cuentas,
    movimientos_de,
)

logger = logging.getLogger(__name__)


def ahora_en_hermosillo() -> datetime:
    return datetime.now(ZONA_HORARIA).replace(microsecond=0, tzinfo=None)


class CuentaNoEncontrada(Exception):
    pass


@dataclass(frozen=True)
class AjusteDelBanco:
    """Depósito o retiro que el Banco aplica desde su ventanilla a una de sus cuentas."""

    numero_cuenta: str
    tipo_operacion: TipoOperacion
    importe: Decimal
    concepto: str

    def como_solicitud(
        self, folio_operacion: str, titular: str | None, fecha_hora: datetime
    ) -> SolicitudValidada:
        es_deposito = self.tipo_operacion == TipoOperacion.DEPOSITO
        return SolicitudValidada(
            folio_solicitud=folio_del_banco(folio_operacion),
            sistema_solicitante=OrigenTransaccion.BCO,
            tipo_operacion=self.tipo_operacion,
            fecha_hora_solicitud=fecha_hora,
            cuenta_origen=self.numero_cuenta,
            cuenta_destino=self.numero_cuenta if es_deposito else None,
            titular_origen=titular,
            importe=self.importe,
            concepto=self.concepto,
            campos_invalidos=frozenset(),
        )


class ProcesadorTransacciones:
    def __init__(
        self,
        sesion: AsyncSession,
        cuentas: RepositorioCuentas,
        transacciones: RepositorioTransacciones,
    ) -> None:
        self.sesion = sesion
        self.cuentas = cuentas
        self.transacciones = transacciones

    async def procesar(self, solicitud: SolicitudValidada) -> Transaccion:
        """Procesa cada folio_solicitud una vez; si se repite, devuelve el comprobante original."""
        try:
            return await self.procesar_solicitud(solicitud)
        except FolioSolicitudRepetido:
            return await self.comprobante_original(solicitud)
        except Exception:
            # El rollback ya deshizo los movimientos; se registra la R05 en otra transacción.
            logger.exception("Error técnico al procesar %s", solicitud.folio_solicitud)

        try:
            return await self.registrar_r05(solicitud)
        except FolioSolicitudRepetido:
            return await self.comprobante_original(solicitud)

    async def comprobante_original(self, solicitud: SolicitudValidada) -> Transaccion:
        """Otra solicitud con el mismo folio se registró al mismo tiempo que esta."""
        return await self.transacciones.obtener_por_folio_solicitud(solicitud.folio_solicitud)

    async def procesar_solicitud(self, solicitud: SolicitudValidada) -> Transaccion:
        async with self.sesion.begin():
            if solicitud.folio_solicitud is not None:
                existente = await self.transacciones.buscar_por_folio_solicitud(
                    solicitud.folio_solicitud
                )
                if existente is not None:
                    return existente
            rechazo = solicitud.rechazo or await self.evaluar_cuentas_bloqueadas(solicitud)
            fecha_hora = ahora_en_hermosillo()
            folio = await self.transacciones.reservar_folio_operacion(fecha_hora)
            movimientos = [] if rechazo else await self.aplicar_movimientos(folio, solicitud)
            transaccion = nueva_transaccion(solicitud, folio, fecha_hora, rechazo)
            await self.transacciones.registrar(transaccion, movimientos)
        return transaccion

    async def registrar_r05(self, solicitud: SolicitudValidada) -> Transaccion:
        async with self.sesion.begin():
            fecha_hora = ahora_en_hermosillo()
            folio = await self.transacciones.reservar_folio_operacion(fecha_hora)
            transaccion = nueva_transaccion(solicitud, folio, fecha_hora, CodigoRechazo.R05)
            await self.transacciones.registrar(transaccion, [])
        return transaccion

    async def procesar_ajuste(self, ajuste: AjusteDelBanco) -> TransaccionDetallada:
        """Aplica el ajuste con las mismas reglas que una transacción; R05 si falla al aplicarlo."""
        try:
            return await self.aplicar_ajuste(ajuste)
        except CuentaNoEncontrada:
            raise
        except Exception:
            logger.exception(
                "Error técnico al aplicar el ajuste del Banco a %s", ajuste.numero_cuenta
            )
        return await self.registrar_ajuste_r05(ajuste)

    async def registrar_ajuste_r05(self, ajuste: AjusteDelBanco) -> TransaccionDetallada:
        async with self.sesion.begin():
            motivos = await self.transacciones.motivos_de_rechazo()
            titular = await self.cuentas.titular_de(ajuste.numero_cuenta, solo_visibles=True)
            fecha_hora = ahora_en_hermosillo()
            folio = await self.transacciones.reservar_folio_operacion(fecha_hora)
            solicitud = ajuste.como_solicitud(folio, titular, fecha_hora)
            transaccion = nueva_transaccion(solicitud, folio, fecha_hora, CodigoRechazo.R05)
            await self.transacciones.registrar(transaccion, [])
        return TransaccionDetallada(transaccion, titular, motivos[CodigoRechazo.R05], [])

    async def aplicar_ajuste(self, ajuste: AjusteDelBanco) -> TransaccionDetallada:
        async with self.sesion.begin():
            # Se leen antes de bloquear la cuenta, para no alargar el bloqueo.
            motivos = await self.transacciones.motivos_de_rechazo()
            cuentas = await self.cuentas.bloquear({ajuste.numero_cuenta}, solo_visibles=True)
            cuenta = cuentas.get(ajuste.numero_cuenta)
            if cuenta is None:
                raise CuentaNoEncontrada(ajuste.numero_cuenta)
            fecha_hora = ahora_en_hermosillo()
            folio = await self.transacciones.reservar_folio_operacion(fecha_hora)
            # El Banco opera sobre la cuenta a nombre de su titular: R04 no aplica.
            solicitud = ajuste.como_solicitud(folio, cuenta.titular, fecha_hora)
            rechazo = evaluar_cuentas(
                ajuste.tipo_operacion, cuenta, None, cuenta.titular, ajuste.importe
            )
            movimientos = [] if rechazo else await self.aplicar_movimientos(folio, solicitud)
            transaccion = nueva_transaccion(solicitud, folio, fecha_hora, rechazo)
            await self.transacciones.registrar(transaccion, movimientos)
        motivo = motivos[rechazo] if rechazo else None
        return TransaccionDetallada(transaccion, cuenta.titular, motivo, movimientos)

    async def evaluar_cuentas_bloqueadas(
        self, solicitud: SolicitudValidada
    ) -> CodigoRechazo | None:
        numeros = {solicitud.cuenta_origen, solicitud.cuenta_destino} - {None}
        cuentas = await self.cuentas.bloquear(numeros)
        return evaluar_cuentas(
            solicitud.tipo_operacion,
            cuentas.get(solicitud.cuenta_origen),
            cuentas.get(solicitud.cuenta_destino),
            solicitud.titular_origen,
            solicitud.importe,
        )

    async def aplicar_movimientos(
        self, folio: str, solicitud: SolicitudValidada
    ) -> list[Movimiento]:
        movimientos = []
        for tipo_movimiento, numero_cuenta in movimientos_de(
            solicitud.tipo_operacion, solicitud.cuenta_origen, solicitud.cuenta_destino
        ):
            if tipo_movimiento == TipoMovimiento.RETIRO:
                saldo_resultante = await self.cuentas.cargar(numero_cuenta, solicitud.importe)
            else:
                saldo_resultante = await self.cuentas.abonar(numero_cuenta, solicitud.importe)
            movimientos.append(
                Movimiento(
                    folio_operacion=folio,
                    tipo_movimiento=tipo_movimiento,
                    numero_cuenta=numero_cuenta,
                    importe=solicitud.importe,
                    saldo_resultante=saldo_resultante,
                )
            )
        return movimientos


def nueva_transaccion(
    solicitud: SolicitudValidada,
    folio: str,
    fecha_hora: datetime,
    rechazo: CodigoRechazo | None,
) -> Transaccion:
    return Transaccion(
        folio_operacion=folio,
        folio_solicitud=solicitud.folio_solicitud,
        sistema_solicitante=solicitud.sistema_solicitante,
        tipo_operacion=solicitud.tipo_operacion,
        cuenta_origen=solicitud.cuenta_origen,
        cuenta_destino=solicitud.cuenta_destino,
        importe=solicitud.importe,
        concepto=solicitud.concepto,
        estatus=Estatus.RECHAZADA if rechazo else Estatus.APROBADA,
        codigo_rechazo=rechazo,
        fecha_hora=fecha_hora,
        fecha_hora_solicitud=solicitud.fecha_hora_solicitud,
    )
