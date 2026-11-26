from collections.abc import Mapping
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import ZONA_HORARIA, CodigoRechazo, Estatus
from app.modelos import Transaccion
from app.repositorios.transacciones import RepositorioTransacciones
from app.servicios.reglas import SolicitudValidada, validar_solicitud


def ahora_en_hermosillo() -> datetime:
    return datetime.now(ZONA_HORARIA).replace(microsecond=0, tzinfo=None)


class ProcesadorTransacciones:
    def __init__(self, sesion: AsyncSession, transacciones: RepositorioTransacciones) -> None:
        self.sesion = sesion
        self.transacciones = transacciones

    async def procesar(self, datos: Mapping[str, object]) -> Transaccion:
        solicitud = validar_solicitud(datos)
        if solicitud.rechazo is None:
            raise NotImplementedError("Las solicitudes válidas se procesan a partir de T7")
        return await self.registrar(solicitud, Estatus.RECHAZADA, solicitud.rechazo)

    async def registrar(
        self, solicitud: SolicitudValidada, estatus: Estatus, rechazo: CodigoRechazo | None
    ) -> Transaccion:
        async with self.sesion.begin():
            fecha_hora = ahora_en_hermosillo()
            transaccion = Transaccion(
                folio_operacion=await self.transacciones.reservar_folio_operacion(fecha_hora),
                folio_solicitud=solicitud.folio_solicitud,
                sistema_solicitante=solicitud.sistema_solicitante,
                tipo_operacion=solicitud.tipo_operacion,
                cuenta_origen=solicitud.cuenta_origen,
                cuenta_destino=solicitud.cuenta_destino,
                importe=solicitud.importe,
                concepto=solicitud.concepto,
                estatus=estatus,
                codigo_rechazo=rechazo,
                fecha_hora=fecha_hora,
                fecha_hora_solicitud=solicitud.fecha_hora_solicitud,
            )
            await self.transacciones.registrar(transaccion)
        return transaccion
