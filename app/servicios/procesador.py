import logging
from collections.abc import Mapping
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import ZONA_HORARIA, CodigoRechazo, Estatus, TipoMovimiento
from app.modelos import Movimiento, Transaccion
from app.repositorios.cuentas import RepositorioCuentas
from app.repositorios.transacciones import FolioSolicitudRepetido, RepositorioTransacciones
from app.servicios.reglas import (
    SolicitudValidada,
    evaluar_cuentas,
    movimientos_de,
    validar_solicitud,
)

logger = logging.getLogger(__name__)


def ahora_en_hermosillo() -> datetime:
    return datetime.now(ZONA_HORARIA).replace(microsecond=0, tzinfo=None)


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

    async def procesar(self, datos: Mapping[str, object]) -> Transaccion:
        """Procesa cada folio_solicitud una vez; si se repite, devuelve el comprobante original."""
        solicitud = validar_solicitud(datos)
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
        return await self.transacciones.buscar_por_folio_solicitud(solicitud.folio_solicitud)

    async def procesar_solicitud(self, solicitud: SolicitudValidada) -> Transaccion:
        async with self.sesion.begin():
            if solicitud.folio_solicitud is not None:
                existente = await self.transacciones.buscar_por_folio_solicitud(
                    solicitud.folio_solicitud
                )
                if existente is not None:
                    return existente
            rechazo = solicitud.rechazo or await self.evaluar_cuentas(solicitud)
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

    async def evaluar_cuentas(self, solicitud: SolicitudValidada) -> CodigoRechazo | None:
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
