import { beforeEach, describe, expect, it } from "vitest";
import { readDeviceShift, saveDeviceShift, readTheme, saveTheme, readDivisor, saveDivisor } from "./device-preferences";

describe("preferências no celular", () => {
  beforeEach(() => localStorage.clear());
  it("salva os sete dias, entrada, saída e almoço sem rede e separado por pessoa", () => {
    const shift = { start: "07:00", end: "16:00", lunchMinutes: 60, workDays: [0, 1, 2, 3, 4, 5, 6] };
    saveDeviceShift("ana", shift);
    expect(readDeviceShift("ana")).toEqual(shift);
    expect(readDeviceShift("jorge")).toBeNull();
  });
  it("rejeita dias fora de 0 a 6 e horários inválidos", () => {
    expect(() => saveDeviceShift("ana", { start: "08:00", end: "17:20", lunchMinutes: 90, workDays: [7] })).toThrow();
    expect(() => saveDeviceShift("ana", { start: "18:00", end: "17:20", lunchMinutes: 90, workDays: [1] })).toThrow();
  });
  it("mantém a escolha entre os dois temas claros", () => {
    expect(readTheme()).toBe("material");
    saveTheme("mint"); expect(readTheme()).toBe("mint");
    saveTheme("material"); expect(readTheme()).toBe("material");
  });
  it("salva divisor por pessoa com padrão de 200h", () => {
    expect(readDivisor("ana")).toBe(200);
    saveDivisor("ana", 220); expect(readDivisor("ana")).toBe(220);
    expect(readDivisor("jorge")).toBe(200);
    expect(() => saveDivisor("ana", 0)).toThrow();
  });
});