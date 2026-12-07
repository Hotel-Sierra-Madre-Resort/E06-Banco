import { afterEach, describe, expect, it, vi } from "vitest";

import type { MovimientoCuenta, ResumenCuenta } from "@/api/cuentas";
import type { MovimientoLibro } from "@/api/movimientos";
import type { ResumenTransaccion } from "@/api/transacciones";
import {
  copiarAlPortapapeles,
  descargadorCsv,
  descargarCsvCuentas,
  descargarCsvEstadoCuenta,
  descargarCsvMovimientos,
  descargarCsvTransacciones,
  generarCsvCuentas,
  generarCsvEstadoCuenta,
  generarCsvMovimientos,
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

// Como una hoja de cálculo: la comilla solo delimita si abre el campo; a mitad de campo es literal.
function celdasComoHojaDeCalculo(fila: string, separador: "," | ";"): string[] {
  const celdas: string[] = [];
  let posicion = 0;
  while (posicion <= fila.length) {
    let valor = "";
    if (fila[posicion] === '"') {
      posicion += 1;
      while (posicion < fila.length) {
        if (fila.startsWith('""', posicion)) {
          valor += '"';
          posicion += 2;
        } else if (fila[posicion] === '"') {
          posicion += 1;
          break;
        } else {
          valor += fila[posicion];
          posicion += 1;
        }
      }
    }
    const fin = fila.indexOf(separador, posicion);
    valor += fila.slice(posicion, fin === -1 ? undefined : fin);
    celdas.push(valor);
    posicion = fin === -1 ? fila.length + 1 : fin + 1;
  }
  return celdas;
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

  it("ninguna celda empieza con fórmula al abrir con ',' o ';' como separador", () => {
    const conceptos = [
      "x\t=1+1",
      "x;=1+1;",
      "x;  @SUM(1)",
      "a;+cmd|calc!A0;",
      "a;-2+3;",
      'a;"=1+1;b',
      'a;"+1+1;b',
      'a;"-1+1;b',
      'a;"@SUM(1);b',
      'a;" =1+1;b',
      "=1+1",
      "\u00A0+1",
    ];
    const csv = generarCsvTransacciones(
      conceptos.map((concepto, indice) =>
        crearResumen({ folio_operacion: `OP-2026-00020${indice}`, concepto }),
      ),
    );
    const filas = csv.split("\r\n").slice(1);

    for (const separador of [",", ";"] as const) {
      for (const fila of filas) {
        const peligrosas = celdasComoHojaDeCalculo(fila, separador).filter((celda) =>
          /^[\s\u00A0]*[=+\-@]/.test(celda),
        );
        expect(peligrosas, `${separador} en ${fila}`).toEqual([]);
      }
    }
    expect(csv).not.toContain("\t");
  });

  it("neutraliza una fórmula al inicio de cualquier línea dentro de la celda o tras coma", () => {
    const csv = generarCsvTransacciones([
      crearResumen({ concepto: 'x\n=1+1&"\r\n @A1' }),
      crearResumen({ folio_operacion: "OP-2026-000102", concepto: 'a\n"=1+1\nb' }),
      crearResumen({ folio_operacion: "OP-2026-000103", concepto: 'a\r\n" +SUM(1)\nb' }),
      crearResumen({ folio_operacion: "OP-2026-000104", concepto: "Pago\n,=1+1,x" }),
      crearResumen({ folio_operacion: "OP-2026-000105", concepto: 'Pago\n,"=1+1,x' }),
    ]);

    expect(csv).toContain(`"x\n'=1+1&""\r\n' @A1"`);
    expect(csv).toContain(`"a\n'""=1+1\nb"`);
    expect(csv).toContain(`"a\r\n'"" +SUM(1)\nb"`);
    expect(csv).toContain(`"Pago\n,'=1+1,x"`);
    expect(csv).toContain(`"Pago\n,'""=1+1,x"`);
  });

  it("exporta los importes negativos como número, sin prefijo de texto", () => {
    const csv = generarCsvTransacciones([crearResumen({ importe: -5 })]);

    expect(csv.split("\r\n")[1]).toContain(",-5.00,");
  });

  it("retira el enlace temporal aunque el clic de descarga falle", () => {
    vi.useFakeTimers();
    const revocar = vi.fn();
    Object.defineProperties(URL, {
      createObjectURL: { value: () => "blob:prueba", configurable: true },
      revokeObjectURL: { value: revocar, configurable: true },
    });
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

    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    await expect(copiarAlPortapapeles("a,b")).rejects.toThrow(
      "El navegador no permite copiar al portapapeles en este contexto.",
    );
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

  it("genera y descarga CSV de cuentas con BOM UTF-8 y protección anti-fórmulas", () => {
    const guardarSpy = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});
    const cuentas: ResumenCuenta[] = [
      {
        numero_cuenta: "6620318475",
        titular: "=Titular Peligroso",
        tipo_cliente: "GENERAL",
        estatus: "ACTIVA",
        saldo: 36869.5,
        fecha_apertura: "2026-01-01",
        sistema: "RES",
        ultimo_movimiento: "2026-12-03T16:49:36-07:00",
      },
      {
        numero_cuenta: "3514126810",
        titular: "Mariana Salcido Ruiz",
        tipo_cliente: "GENERAL",
        estatus: "INACTIVA",
        saldo: 5000,
        fecha_apertura: "2026-01-01",
        sistema: null,
        ultimo_movimiento: null,
      },
    ];

    const csv = generarCsvCuentas(cuentas);
    const lineas = csv.split("\r\n");
    expect(lineas[0]).toBe(
      "Número de cuenta,Titular,Tipo,Sistema,Estatus,Saldo,Fecha de apertura,Último movimiento",
    );
    expect(lineas[1]).toBe(
      "6620318475,'=Titular Peligroso,GENERAL,RES,ACTIVA,36869.50,2026-01-01,2026-12-03T16:49:36-07:00",
    );
    expect(lineas[2]).toBe("3514126810,Mariana Salcido Ruiz,GENERAL,Común,INACTIVA,5000.00,2026-01-01,");

    const archivo = descargarCsvCuentas(cuentas, new Date("2026-12-05T18:00:00-07:00"));
    expect(archivo).toBe("cuentas_2026-12-05.csv");
    expect(guardarSpy.mock.calls[0]?.[0]?.startsWith("\uFEFF")).toBe(true);
  });

  it("genera y descarga CSV de estado de cuenta con BOM UTF-8 y protección anti-fórmulas", () => {
    const guardarSpy = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});
    const movimientos: MovimientoCuenta[] = [
      {
        folio_operacion: "OP-2026-000148",
        fecha_hora: "2026-12-03T16:49:36-07:00",
        tipo_movimiento: "RETIRO",
        tipo_operacion: "TRANSFERENCIA",
        importe: 1850,
        saldo_resultante: 36869.5,
        contraparte: "2047391856",
        sistema_solicitante: "RES",
        concepto: "+SUM(1)",
      },
    ];

    const csv = generarCsvEstadoCuenta(movimientos);
    const lineas = csv.split("\r\n");
    expect(lineas[0]).toBe(
      "Fecha y hora,Folio,Operación,Concepto,Contraparte,Sistema,Cargo,Abono,Saldo resultante",
    );
    expect(lineas[1]).toBe(
      "2026-12-03T16:49:36-07:00,OP-2026-000148,TRANSFERENCIA,'+SUM(1),2047391856,RES,1850.00,,36869.50",
    );

    const archivo = descargarCsvEstadoCuenta(
      "6620318475",
      movimientos,
      new Date("2026-12-05T18:00:00-07:00"),
    );
    expect(archivo).toBe("estado_cuenta_6620318475_2026-12-05.csv");
    expect(guardarSpy.mock.calls[0]?.[0]?.startsWith("\uFEFF")).toBe(true);
  });

  it("genera y descarga CSV del libro de movimientos con BOM UTF-8 y protección anti-fórmulas", () => {
    const guardarSpy = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});
    const movimientos: MovimientoLibro[] = [
      {
        folio_operacion: "OP-2026-000148",
        fecha_hora: "2026-12-03T16:49:36-07:00",
        numero_cuenta: "6620318475",
        titular: "=Titular Peligroso",
        tipo_movimiento: "RETIRO",
        tipo_operacion: "TRANSFERENCIA",
        importe: 1850,
        saldo_resultante: 36869.5,
        contraparte: "2047391856",
        sistema_solicitante: "RES",
        concepto: "+SUM(1)",
      },
      {
        folio_operacion: "OP-2026-000201",
        fecha_hora: "2026-12-06T12:00:00-07:00",
        numero_cuenta: "3514126802",
        titular: "Hotel Sierra Madre",
        tipo_movimiento: "DEPOSITO",
        tipo_operacion: "DEPOSITO",
        importe: 500,
        saldo_resultante: 50500,
        contraparte: null,
        sistema_solicitante: "BCO",
        concepto: "Recarga de ventanilla",
      },
    ];

    const csv = generarCsvMovimientos(movimientos);
    const lineas = csv.split("\r\n");
    expect(lineas[0]).toBe(
      "Fecha y hora,Folio,Cuenta,Titular,Operación,Concepto,Contraparte,Sistema,Cargo,Abono,Saldo resultante",
    );
    expect(lineas[1]).toBe(
      "2026-12-03T16:49:36-07:00,OP-2026-000148,6620318475,'=Titular Peligroso,TRANSFERENCIA,'+SUM(1),2047391856,RES,1850.00,,36869.50",
    );
    expect(lineas[2]).toBe(
      "2026-12-06T12:00:00-07:00,OP-2026-000201,3514126802,Hotel Sierra Madre,DEPOSITO,Recarga de ventanilla,,BCO,,500.00,50500.00",
    );

    const archivo = descargarCsvMovimientos(movimientos, new Date("2026-12-07T02:00:00Z"));
    expect(archivo).toBe("movimientos_2026-12-06.csv");
    expect(guardarSpy.mock.calls[0]?.[0]?.startsWith("\uFEFF")).toBe(true);
  });
});
