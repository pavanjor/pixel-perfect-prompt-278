import { describe, expect, it } from "vitest";
import { calculateDay, HOURLY_50, HOURLY_100, SALARY } from "./overtime";

const weekday = { date: "2026-11-23", arrival: "07:00", departure: "17:30", type: "auto" as const };
describe("regras de horas extras do arquivo", () => {
  it("usa salário de R$ 2182,79 e divisor de 200 horas", () => {
    expect(SALARY).toBe(2182.79);
    expect(HOURLY_50).toBeCloseTo(16.370925);
    expect(HOURLY_100).toBeCloseTo(21.8279);
  });
  it("considera chegada antes das 08h e saída depois das 17h30 a 50%", () => {
    expect(calculateDay(weekday)).toEqual({ minutes: 60, rate: 50, value: HOURLY_50 });
    expect(calculateDay({ ...weekday, departure: "18:30" }).minutes).toBe(120);
    expect(calculateDay({ ...weekday, arrival: "08:00" }).minutes).toBe(0);
  });
  it("conta o sábado inteiro a 50% por padrão, sem descontar almoço", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-21" })).toEqual({ minutes: 630, rate: 50, value: 10.5 * HOURLY_50 });
  });
  it("permite configurar o sábado inteiro a 100%", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-21" }, { saturdayMode: "100" })).toEqual({ minutes: 630, rate: 100, value: 10.5 * HOURLY_100 });
  });
  it("permite não contabilizar o sábado", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-21" }, { saturdayMode: "none" })).toEqual({ minutes: 0, rate: 0, value: 0 });
  });
  it("considera sexta-feira expediente normal a 50%", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-27" })).toEqual({ minutes: 60, rate: 50, value: HOURLY_50 });
  });
  it("considera domingo a 100% sem descontar almoço", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-22" })).toEqual({ minutes: 630, rate: 100, value: 10.5 * HOURLY_100 });
  });
  it("reconhece os feriados de 2026 do arquivo e feriado manual", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-20" }).rate).toBe(100);
    expect(calculateDay({ ...weekday, type: "feriado" }).rate).toBe(100);
  });
  it("não desconta almoço em feriado automático ou manual", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-20" }).minutes).toBe(630);
    expect(calculateDay({ ...weekday, type: "feriado" }).minutes).toBe(630);
  });
  it("não gera horas ou valor para folga", () => {
    expect(calculateDay({ ...weekday, type: "folga" })).toEqual({ minutes: 0, rate: 0, value: 0 });
  });
  it("rejeita saída anterior ou igual à chegada", () => {
    expect(() => calculateDay({ ...weekday, departure: "06:00" })).toThrow();
    expect(() => calculateDay({ ...weekday, departure: "07:00" })).toThrow();
  });
  it("não conta horas fora do intervalo realmente trabalhado", () => {
    expect(calculateDay({ ...weekday, arrival: "06:00", departure: "07:00" }).minutes).toBe(60);
    expect(calculateDay({ ...weekday, arrival: "18:00", departure: "19:00" }).minutes).toBe(60);
  });
});