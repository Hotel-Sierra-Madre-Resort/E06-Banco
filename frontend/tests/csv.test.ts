import { afterEach, describe, expect, it, vi } from "vitest";

import type { ResumenTransaccion } from "@/api/transacciones";
import {
  copiarAlPortapapeles,
  descargadorCsv,
  descargarCsvTransacciones,
  generarCsvTransacciones,
} from "@/lib/csv";

function crearResumen(sobreescritura: Partial<ResumenTransaccion> = {}): ResumenTransaccion {
  return {
    folio_operacion: "OP-2026-000101",
    folio_solicitud: "RES-2026-000001",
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

describe("utilidades CSV", () => {
  const descriptorClipboardOriginal = Object.getOwnPropertyDescriptor(navigator, "clipboard");

  afterEach(() => {
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (descriptorClipboardOriginal) {
      Object.defineProperty(navigator, "clipboard", descriptorClipboardOriginal);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("serializa encabezados legibles, filas y valores nulos según RFC 4180", () => {
    const csv = generarCsvTransacciones([
      crearResumen(),
      crearResumen({
        folio_operacion: "OP-2026-000102",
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
    ]);

    const lineas = csv.split("\r\n");
    expect(lineas).toHaveLength(3);
    expect(lineas[0]).toBe(
      "Folio de operación,Folio de solicitud,Fecha y hora,Sistema,Tipo de operación,Cuenta origen,Cuenta destino,Importe,Estatus,Código de rechazo,Concepto",
    );
    expect(lineas[1]).toBe(
      "OP-2026-000101,RES-2026-000001,2026-11-15T09:04:12-07:00,RES,TRANSFERENCIA,3514126802,8103021410,16650.00,APROBADA,,Pago reservación SMR-2026-00142",
    );
    expect(lineas[2]).toBe(
      "OP-2026-000102,,2026-11-15T09:04:12-07:00,,RETIRO,,,,RECHAZADA,R06,",
    );
  });

  it("escapa comas, comillas dobles y saltos de línea y neutraliza inyección de fórmulas", () => {
    const csv = generarCsvTransacciones([
      crearResumen({
        concepto: 'Abono "VIP", habitación 204\nPiso 2',
      }),
      crearResumen({
        folio_operacion: "OP-2026-000103",
        concepto: "=SUM(A1:A2)",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000104",
        concepto: "+cmd|' /C calc'!A0",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000105",
        concepto: "-100+200",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000106",
        concepto: "@HYPERLINK()",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000107",
        concepto: "\tTAB",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000108",
        concepto: "\rCR",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000109",
        concepto: " =1+1",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000110",
        concepto: "  +SUM(A1)",
      }),
      crearResumen({
        folio_operacion: "OP-2026-000111",
        concepto: "\n=1+1",
      }),
    ]);

    expect(csv).toContain('"Abono ""VIP"", habitación 204\nPiso 2"');
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain("'+cmd|' /C calc'!A0");
    expect(csv).toContain("'-100+200");
    expect(csv).toContain("'@HYPERLINK()");
    expect(csv).toContain(",, TAB");
    expect(csv).not.toContain("\t");
    expect(csv).toContain('"\'\rCR"');
    expect(csv).toContain("' =1+1");
    expect(csv).toContain("'  +SUM(A1)");
    expect(csv).toContain('"\'\n\'=1+1"');
  });

  it("no deja fórmulas sueltas tras un tabulador o un punto y coma a mitad de celda", () => {
    const csv = generarCsvTransacciones([
      crearResumen({ concepto: "x\t=1+1" }),
      crearResumen({ folio_operacion: "OP-2026-000102", concepto: "x;=1+1" }),
      crearResumen({ folio_operacion: "OP-2026-000103", concepto: "x;  @SUM(1)" }),
    ]);
    const [, tabulador, puntoYComa, arroba] = csv.split("\r\n");

    expect(tabulador?.endsWith(",x =1+1")).toBe(true);
    expect(puntoYComa?.endsWith(',"x;=1+1"')).toBe(true);
    expect(arroba?.endsWith(',"x;  @SUM(1)"')).toBe(true);
  });

  it("neutraliza una fórmula al inicio de cualquier línea dentro de la celda", () => {
    const csv = generarCsvTransacciones([crearResumen({ concepto: 'x\n=1+1&"\r\n @A1' })]);

    expect(csv).toContain(`"x\n'=1+1&""\r\n' @A1"`);
  });

  it("exporta los importes negativos como número, sin prefijo de texto", () => {
    const csv = generarCsvTransacciones([crearResumen({ importe: -5 })]);

    expect(csv.split("\r\n")[1]).toContain(",-5.00,");
  });

  it("retira el enlace temporal aunque el clic de descarga falle", () => {
    vi.useFakeTimers();
    const revocar = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: () => "blob:prueba", configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revocar, configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("bloqueado");
    });

    expect(() => descargadorCsv.guardar("a,b", "x.csv")).toThrow("bloqueado");
    expect(document.querySelector('a[download="x.csv"]')).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(revocar).toHaveBeenCalledWith("blob:prueba");
  });

  it("copia al portapapeles con navigator.clipboard y propaga error si falla", async () => {
    const writeTextMock = vi.fn().mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    await copiarAlPortapapeles("a,b\r\n1,2");
    expect(writeTextMock).toHaveBeenCalledWith("a,b\r\n1,2");

    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn().mockRejectedValueOnce(new Error("Permiso denegado")),
      },
      configurable: true,
    });

    await expect(copiarAlPortapapeles("a,b")).rejects.toThrow("Permiso denegado");
  });

  it("descarga archivo CSV con BOM UTF-8 y fecha Hermosillo en el nombre", () => {
    const guardarSpy = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});
    const fecha = new Date("2026-12-01T02:00:00Z"); // 2026-11-30 19:00 en Hermosillo (-07:00)

    const nombre = descargarCsvTransacciones([crearResumen()], fecha);

    expect(nombre).toBe("bitacora_transacciones_2026-11-30.csv");
    expect(guardarSpy).toHaveBeenCalledTimes(1);
    const [contenido, archivo] = guardarSpy.mock.calls[0] ?? [];
    expect(archivo).toBe("bitacora_transacciones_2026-11-30.csv");
    expect(contenido?.startsWith("\uFEFF")).toBe(true);
    expect(contenido).toContain("OP-2026-000101");
  });
});
