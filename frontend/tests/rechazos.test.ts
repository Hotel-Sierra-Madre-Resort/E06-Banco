import { describe, expect, it } from "vitest";

import { CODIGOS_RECHAZO, NOMBRES_SISTEMAS, SISTEMAS_SOLICITANTES } from "@/lib/formato";
import { PISTAS_RECHAZO, pistaRechazo } from "@/lib/rechazos";

describe("catálogos de pistas y sistemas", () => {
  it("cubre los 6 códigos R01–R06 con pistas no vacías", () => {
    for (const codigo of CODIGOS_RECHAZO) {
      expect(PISTAS_RECHAZO[codigo].trim().length).toBeGreaterThan(10);
      expect(pistaRechazo(codigo)).toBe(PISTAS_RECHAZO[codigo]);
    }
  });

  it("cubre los 8 sistemas solicitantes con nombre de área", () => {
    for (const sistema of SISTEMAS_SOLICITANTES) {
      expect(NOMBRES_SISTEMAS[sistema].trim().length).toBeGreaterThan(3);
    }
  });
});
