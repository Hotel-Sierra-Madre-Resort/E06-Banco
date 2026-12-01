import { afterEach, describe, expect, it, vi } from "vitest";

import type { ResumenTransaccion } from "@/api/transacciones";
import { construirPdfBitacora, descargadorPdf, exportarBitacoraPdf } from "@/lib/pdf";

function crearResumen(indice: number, sobreescritura: Partial<ResumenTransaccion> = {}): ResumenTransaccion {
  const consecutivo = String(indice).padStart(6, "0");
  return {
    folio_operacion: `OP-2026-${consecutivo}`,
    folio_solicitud: `RES-2026-${consecutivo}`,
    fecha_hora: "2026-11-15T09:04:12-07:00",
    tipo_operacion: "TRANSFERENCIA",
    cuenta_origen: "3514126802",
    cuenta_destino: "8103021410",
    importe: 16650.0,
    estatus: "APROBADA",
    codigo_rechazo: null,
    sistema_solicitante: "RES",
    concepto: "Pago reservación SMR-2026-00142",
    ...sobreescritura,
  };
}

describe("exportación PDF de la bitácora", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("construye un documento PDF válido con encabezado, filtros y campos nulos", () => {
    const documento = construirPdfBitacora(
      [
        crearResumen(1),
        crearResumen(2, {
          folio_solicitud: null,
          tipo_operacion: "RETIRO",
          cuenta_origen: null,
          cuenta_destino: null,
          importe: null,
          estatus: "RECHAZADA",
          codigo_rechazo: "R06",
          sistema_solicitante: null,
          concepto: null,
        }),
      ],
      {
        q: "SMR",
        estatus: "RECHAZADA",
        tipo_operacion: "",
        sistema_solicitante: "RES",
      },
      new Date("2026-11-30T15:30:00-07:00"),
    );

    const bytes = new Uint8Array(documento.output("arraybuffer"));
    const encabezado = new TextDecoder().decode(bytes.slice(0, 5));
    expect(encabezado).toBe("%PDF-");
    expect(documento.getNumberOfPages()).toBe(1);
  });

  it("pagina automáticamente cuando el listado visible excede una hoja", () => {
    const filas = Array.from({ length: 45 }, (_, idx) => crearResumen(idx + 1));
    const documento = construirPdfBitacora(
      filas,
      {
        q: "",
        estatus: "",
        tipo_operacion: "",
        sistema_solicitante: "",
      },
      new Date("2026-11-30T15:30:00-07:00"),
    );

    expect(documento.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });

  it("descarga el archivo bitacora_transacciones_<YYYY-MM-DD>.pdf usando fecha Hermosillo", () => {
    const fechaReferencia = new Date("2026-11-30T15:30:00-07:00");
    const guardarSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});

    const nombre = exportarBitacoraPdf(
      [crearResumen(1)],
      { q: "", estatus: "", tipo_operacion: "", sistema_solicitante: "" },
      fechaReferencia,
    );

    expect(nombre).toBe("bitacora_transacciones_2026-11-30.pdf");
    expect(guardarSpy).toHaveBeenCalledTimes(1);
    expect(guardarSpy.mock.calls[0]?.[1]).toBe("bitacora_transacciones_2026-11-30.pdf");
  });
});
