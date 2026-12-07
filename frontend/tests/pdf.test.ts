import { afterEach, describe, expect, it, vi } from "vitest";

import type { DetalleCuenta, MovimientoCuenta, PeriodoEstadoCuenta } from "@/api/cuentas";
import type { MovimientoLibro } from "@/api/movimientos";
import type { DetalleTransaccion, ResumenTransaccion } from "@/api/transacciones";
import {
  ANCHO_TABLA_ESTADO_CUENTA,
  ANCHO_TABLA_MOVIMIENTOS,
  COLUMNAS_ESTADO_CUENTA,
  COLUMNAS_MOVIMIENTOS,
  construirPdfBitacora,
  construirPdfEstadoCuenta,
  construirPdfFR0603,
  construirPdfFR0604,
  construirPdfMovimientos,
  descargadorPdf,
  exportarBitacoraPdf,
  exportarEstadoCuentaPdf,
  exportarFR0603Pdf,
  exportarFR0604Pdf,
  exportarMovimientosPdf,
  resumirFiltrosActivos,
  resumirFiltrosMovimientos,
} from "@/lib/pdf";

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

function extraerTextoPdf(doc: ReturnType<typeof construirPdfBitacora>): string {
  const bytes = new Uint8Array(doc.output("arraybuffer"));
  return new TextDecoder("latin1").decode(bytes);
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

    const texto = extraerTextoPdf(documento);
    expect(texto.startsWith("%PDF-")).toBe(true);
    expect(documento.getNumberOfPages()).toBe(1);
    expect(texto).toContain("SIERRA MADRE HOTEL RESORT");
    expect(texto).toContain("Solo lectura");
    expect(texto).not.toContain("IG 6");
    expect(texto).toContain("OP-2026-000001");
    expect(texto).toContain("$16,650.00");
    expect(texto).toContain("R06");

    const docMultilinea = construirPdfBitacora(
      [crearResumen(1, { concepto: "Linea 1\nLinea 2\r\nLinea 3" })],
      { q: "", estatus: "", tipo_operacion: "", sistema_solicitante: "" },
      new Date("2026-11-30T15:30:00-07:00"),
    );
    const textoMultilinea = extraerTextoPdf(docMultilinea);
    expect(textoMultilinea).toContain("Linea 1 Linea 2");

    expect(
      resumirFiltrosActivos({
        q: "SMR",
        estatus: "RECHAZADA",
        codigo_rechazo: "R03",
        desde: "2026-11-01",
        hasta: "2026-11-30",
      }),
    ).toBe('Búsqueda: "SMR" · Estatus: Rechazada · Código: R03 · Desde: 2026-11-01 · Hasta: 2026-11-30');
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

  it("indica en el encabezado qué parte del listado se exporta", () => {
    const sinFiltros = { q: "", estatus: "", tipo_operacion: "", sistema_solicitante: "" } as const;
    const fecha = new Date("2026-11-30T15:30:00-07:00");

    const parcial = extraerTextoPdf(
      construirPdfBitacora([crearResumen(1)], sinFiltros, fecha, {
        total: 300,
        paginaActual: 3,
        totalPaginas: 12,
      }),
    );
    const sinPosicion = extraerTextoPdf(construirPdfBitacora([crearResumen(1)], sinFiltros, fecha));

    expect(parcial).toContain("Registros exportados: 1 de 300");
    expect(parcial).toContain("gina 3 de 12 del listado");
    expect(sinPosicion).toContain("Registros exportados: 1");
    expect(sinPosicion).not.toContain("del listado");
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

  it("genera PDF vectorial válido para FR06-04 y FR06-03 en aprobada, retiro y R06", () => {
    const guardarSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});

    const aprobada: DetalleTransaccion = {
      ...crearResumen(1),
      titular_origen: "Mariana Salcido Ruiz",
      motivo_rechazo: null,
      fecha_hora_solicitud: "2026-11-15T09:04:10-07:00",
      movimientos: [
        {
          tipo_movimiento: "RETIRO",
          numero_cuenta: "3514126802",
          importe: 16650.0,
          saldo_resultante: 33350.0,
        },
        {
          tipo_movimiento: "DEPOSITO",
          numero_cuenta: "8103021410",
          importe: 16650.0,
          saldo_resultante: 116650.0,
        },
      ],
    };

    const retiroR06: DetalleTransaccion = {
      ...crearResumen(2, {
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
      titular_origen: null,
      motivo_rechazo: "Solicitud incompleta o importe inválido",
      fecha_hora_solicitud: null,
      movimientos: [],
    };

    const pdf04Aprobada = extraerTextoPdf(construirPdfFR0604(aprobada));
    expect(pdf04Aprobada.startsWith("%PDF-")).toBe(true);
    expect(pdf04Aprobada).toContain("FR06-04");
    expect(pdf04Aprobada).toContain("OP-2026-000001");
    expect(pdf04Aprobada).toContain("RES-2026-000001");
    expect(pdf04Aprobada).toContain("$16,650.00");
    expect(pdf04Aprobada).toContain("$33,350.00");
    expect(pdf04Aprobada).toContain("$116,650.00");

    const pdf04R06 = extraerTextoPdf(construirPdfFR0604(retiroR06));
    expect(pdf04R06.startsWith("%PDF-")).toBe(true);
    expect(pdf04R06).toContain("Solicitud incompleta");
    expect(pdf04R06).toContain("Sin movimientos");

    const pdf03Aprobada = extraerTextoPdf(construirPdfFR0603(aprobada));
    expect(pdf03Aprobada.startsWith("%PDF-")).toBe(true);
    expect(pdf03Aprobada).toContain("FR06-03");
    expect(pdf03Aprobada).toContain("Mariana Salcido Ruiz");
    expect(pdf03Aprobada).toContain("Pago reservaci");

    const pdf03R06 = extraerTextoPdf(construirPdfFR0603(retiroR06));
    expect(pdf03R06.startsWith("%PDF-")).toBe(true);

    const pdf03Banco = extraerTextoPdf(
      construirPdfFR0603({
        ...aprobada,
        folio_solicitud: "BCO-2026-000001",
        sistema_solicitante: "BCO",
      }),
    );
    expect(pdf03Banco).toContain("Banco");

    const textosLargos: DetalleTransaccion = {
      ...aprobada,
      titular_origen: `${"Nombre Largo Hotel Sierra Madre ".repeat(3)}Final`,
      concepto: `${"Referencia extendida reservacion ".repeat(3)}`,
    };
    const pdf03Largo = extraerTextoPdf(construirPdfFR0603(textosLargos));
    expect(pdf03Largo.startsWith("%PDF-")).toBe(true);
    expect(pdf03Largo).toContain("Nombre Largo Hotel Sierra Madre");
    expect(pdf03Largo).toContain("Referencia extendida");

    expect(exportarFR0604Pdf(aprobada)).toBe("FR06-04_OP-2026-000001.pdf");
    expect(exportarFR0603Pdf(aprobada)).toBe("FR06-03_RES-2026-000001.pdf");
    expect(exportarFR0603Pdf(retiroR06)).toBe("FR06-03_OP-2026-000002.pdf");
    expect(guardarSpy).toHaveBeenCalledTimes(3);
  });

  it("genera PDF vectorial de estado de cuenta con totales del periodo, movimientos y paginación", () => {
    const sumaAnchos = COLUMNAS_ESTADO_CUENTA.reduce((acc, col) => acc + col.ancho, 0);
    expect(sumaAnchos).toBeLessThanOrEqual(ANCHO_TABLA_ESTADO_CUENTA);
    expect(sumaAnchos).toBeCloseTo(ANCHO_TABLA_ESTADO_CUENTA, 5);

    const guardarSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});
    const cuenta: DetalleCuenta = {
      numero_cuenta: "6620318475",
      titular: "Ángel Antonio Apáez Acuña",
      tipo_cliente: "GENERAL",
      estatus: "ACTIVA",
      saldo: 36869.5,
      fecha_apertura: "2026-01-01",
      sistema: "RES",
      ultimo_movimiento: "2026-12-03T16:49:36-07:00",
      transacciones_rechazadas: 2,
    };
    const periodo: PeriodoEstadoCuenta = {
      desde: "2026-11-05",
      hasta: "2026-12-05",
      saldo_inicial: 50000,
      abonos: 1250,
      cargos: 14380.5,
      saldo_final: 36869.5,
    };
    const movimientos: MovimientoCuenta[] = Array.from({ length: 45 }, (_, i) => ({
      folio_operacion: `OP-2026-${String(100 + i).padStart(6, "0")}`,
      fecha_hora: "2026-12-03T16:49:36-07:00",
      tipo_movimiento: i % 2 === 0 ? "RETIRO" : "DEPOSITO",
      tipo_operacion: i % 2 === 0 ? "TRANSFERENCIA" : "DEPOSITO",
      importe: 500,
      saldo_resultante: 36869.5,
      contraparte: i % 2 === 0 ? "2047391856" : null,
      sistema_solicitante: "RES",
      concepto: `Movimiento ${i + 1}`,
    }));

    const doc = construirPdfEstadoCuenta(
      cuenta,
      periodo,
      movimientos,
      new Date("2026-12-05T18:00:00-07:00"),
    );
    const texto = extraerTextoPdf(doc);

    expect(texto.startsWith("%PDF-")).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    expect(texto).toContain("SIERRA MADRE");
    expect(texto).toContain("Solo lectura");
    expect(texto).not.toContain("IG 6");
    expect(texto).toContain("6620318475");
    expect(texto).toContain("OP-2026-000100");
    expect(texto).toContain("OP-2026-000144");
    expect(texto).toContain("$50,000.00");
    expect(texto).toContain("$1,250.00");
    expect(texto).toContain("-$500.00");
    expect(texto).toContain("$14,380.50");
    expect(texto).toContain("$36,869.50");

    const archivo = exportarEstadoCuentaPdf(
      cuenta,
      periodo,
      movimientos,
      new Date("2026-12-05T18:00:00-07:00"),
    );
    expect(archivo).toBe("estado_cuenta_6620318475_2026-12-05.pdf");
    expect(guardarSpy).toHaveBeenCalledTimes(1);
  });

  it("genera PDF vectorial del libro de movimientos con cargo negativo, Banco y paginación", () => {
    const sumaAnchos = COLUMNAS_MOVIMIENTOS.reduce((acc, col) => acc + col.ancho, 0);
    expect(sumaAnchos).toBeCloseTo(ANCHO_TABLA_MOVIMIENTOS, 5);
    expect(ANCHO_TABLA_MOVIMIENTOS).toBe(255);

    expect(
      resumirFiltrosMovimientos({
        q: "recarga",
        numero_cuenta: "6620318475",
        tipo_movimiento: "DEPOSITO",
        tipo_operacion: "DEPOSITO",
        sistema_solicitante: "BCO",
        desde: "2026-12-01",
        hasta: "2026-12-06",
      }),
    ).toBe(
      'Búsqueda: "recarga" · Cuenta: 6620318475 · Movimiento: Abono · Operación: Depósito · Sistema: Banco · Desde: 2026-12-01 · Hasta: 2026-12-06',
    );

    const guardarSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});
    const movimientos: MovimientoLibro[] = Array.from({ length: 45 }, (_, i) => ({
      folio_operacion: `OP-2026-${String(200 + i).padStart(6, "0")}`,
      fecha_hora: "2026-12-06T12:00:00-07:00",
      numero_cuenta: i === 0 ? "6620318475" : "3514126802",
      titular: i === 0 ? "Ángel Antonio" : "Hotel Sierra Madre",
      tipo_movimiento: i % 2 === 0 ? "RETIRO" : "DEPOSITO",
      tipo_operacion: i % 2 === 0 ? "TRANSFERENCIA" : "DEPOSITO",
      importe: 500,
      saldo_resultante: 36869.5,
      contraparte: i % 2 === 0 ? "2047391856" : null,
      sistema_solicitante: i % 2 === 0 ? "RES" : "BCO",
      concepto: `Movimiento ${i + 1}`,
    }));

    const doc = construirPdfMovimientos(
      movimientos,
      {
        q: "",
        numero_cuenta: "",
        tipo_movimiento: "",
        tipo_operacion: "",
        sistema_solicitante: "BCO",
        desde: "",
        hasta: "",
      },
      new Date("2026-12-06T18:00:00-07:00"),
      { total: 120, paginaActual: 1, totalPaginas: 3 },
    );
    const texto = extraerTextoPdf(doc);

    expect(texto.startsWith("%PDF-")).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    expect(texto).toContain("SIERRA MADRE HOTEL RESORT");
    expect(texto).toContain("Libro de Movimientos");
    expect(texto).toContain("Solo lectura");
    expect(texto).not.toContain("IG 6");
    expect(texto).toContain("Registros exportados: 45 de 120");
    expect(texto).toContain("OP-2026-000200");
    expect(texto).toContain("-$500.00");
    expect(texto).toContain("Banco");

    const archivo = exportarMovimientosPdf(
      movimientos.slice(0, 2),
      {
        q: "",
        numero_cuenta: "",
        tipo_movimiento: "",
        tipo_operacion: "",
        sistema_solicitante: "",
        desde: "",
        hasta: "",
      },
      new Date("2026-12-07T02:00:00Z"),
    );
    expect(archivo).toBe("movimientos_2026-12-06.pdf");
    expect(guardarSpy).toHaveBeenCalledTimes(1);
  });
});
