import { describe, expect, it } from "vitest";
import { closingResolver, calculateDay, calculateSalary, DEFAULT_DEPARTURE, FOOD_ALLOWANCE_DEDUCTION, localTime, closingMonth, monthBounds, hourlyRates, HOURLY_50, HOURLY_100, SALARY } from "./overtime";

const weekday = { date: "2026-11-23", arrival: "07:00", departure: "17:20", type: "auto" as const };
describe("horários e composição do salário", () => {
  it("usa saída padrão às 17:20 e permite saída manual", () => {
    expect(DEFAULT_DEPARTURE).toBe("17:20");
    expect(calculateDay({ ...weekday, arrival: "08:00", departure: DEFAULT_DEPARTURE }).minutes).toBe(0);
    expect(calculateDay({ ...weekday, arrival: "08:00", departure: "17:30" }).minutes).toBe(10);
  });
  it("captura hora e minuto do relógio local", () => {
    expect(localTime(new Date(2026, 10, 27, 7, 5))).toBe("07:05");
  });
  it("desconta Previdência de 14% somente do salário base", () => {
    expect(calculateSalary(500).socialSecurity).toBeCloseTo(305.5906);
    expect(calculateSalary(0).socialSecurity).toBeCloseTo(305.5906);
  });
  it("acrescenta Periculosidade de 30% somente do salário base", () => {
    expect(calculateSalary(500).hazardPay).toBeCloseTo(654.837);
    expect(calculateSalary(0).hazardPay).toBeCloseTo(654.837);
  });
  it("desconta auxílio alimentação de R$ 60,00 do salário base", () => {
    expect(FOOD_ALLOWANCE_DEDUCTION).toBe(60);
    expect(calculateSalary(0).foodAllowance).toBe(60);
    expect(calculateSalary(0).total).toBeCloseTo(2472.0364);
  });
  it("soma salário menos Previdência, menos auxílio alimentação, mais Periculosidade e horas extras separadas", () => {
    const result = calculateSalary(500);
    expect(result.base).toBe(2182.79);
    expect(result.overtime).toBe(500);
    expect(result.total).toBeCloseTo(2972.0364);
  });
});
describe("fechamento mensal no dia 10", () => {
  it("inclui dia 10 e inicia o período no dia 11 anterior", () => {
    expect(monthBounds("2026-11")).toEqual({ first: "2026-10-11", next: "2026-11-11" });
    expect(closingMonth("2026-11-10")).toBe("2026-11");
    expect(closingMonth("2026-11-11")).toBe("2026-12");
    expect(closingMonth("2026-10-11")).toBe("2026-11");
  });
  it("mantém o fechamento ao mudar de ano e em fevereiro bissexto", () => {
    expect(monthBounds("2027-01")).toEqual({ first: "2026-12-11", next: "2027-01-11" });
    expect(closingMonth("2026-12-11")).toBe("2027-01");
    expect(monthBounds("2028-03")).toEqual({ first: "2028-02-11", next: "2028-03-11" });
    expect(closingMonth("2028-02-29")).toBe("2028-03");
  });
});
describe("regras de horas extras do arquivo", () => {
  it("usa salário de R$ 2182,79 e divisor de 200 horas", () => {
    expect(SALARY).toBe(2182.79);
    expect(HOURLY_50).toBeCloseTo(16.370925);
    expect(HOURLY_100).toBeCloseTo(21.8279);
  });
  it("considera chegada antes das 08h e saída depois das 17h20 a 50%", () => {
    expect(calculateDay(weekday)).toEqual({ minutes: 60, rate: 50, value: HOURLY_50 });
    expect(calculateDay({ ...weekday, departure: "18:30" }).minutes).toBe(130);
    expect(calculateDay({ ...weekday, arrival: "08:00" }).minutes).toBe(0);
  });
  it("conta o sábado inteiro a 50% por padrão, sem descontar almoço", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-21" })).toEqual({ minutes: 620, rate: 50, value: (620 / 60) * HOURLY_50 });
  });
  it("permite configurar o sábado inteiro a 100%", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-21" }, { saturdayMode: "100" })).toEqual({ minutes: 620, rate: 100, value: (620 / 60) * HOURLY_100 });
  });
  it("permite não contabilizar o sábado", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-21" }, { saturdayMode: "none" })).toEqual({ minutes: 0, rate: 0, value: 0 });
  });
  it("considera sexta-feira expediente normal a 50%", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-27" })).toEqual({ minutes: 60, rate: 50, value: HOURLY_50 });
  });
  it("considera domingo a 100% sem descontar almoço", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-22" })).toEqual({ minutes: 620, rate: 100, value: (620 / 60) * HOURLY_100 });
  });
  it("reconhece os feriados de 2026 do arquivo e feriado manual", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-20" }).rate).toBe(100);
    expect(calculateDay({ ...weekday, type: "feriado" }).rate).toBe(100);
  });
  it("não desconta almoço em feriado automático ou manual", () => {
    expect(calculateDay({ ...weekday, date: "2026-11-20" }).minutes).toBe(620);
    expect(calculateDay({ ...weekday, type: "feriado" }).minutes).toBe(620);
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

describe("fechamento configurável", () => {
  it("fecha no dia 25: período de 26 do mês anterior a 25", () => {
    expect(monthBounds("2026-11", 25)).toEqual({ first: "2026-10-26", next: "2026-11-26" });
    expect(closingMonth("2026-11-25", 25)).toBe("2026-11");
    expect(closingMonth("2026-11-26", 25)).toBe("2026-12");
  });
  it("fecha no dia 28 cobrindo o fim de fevereiro", () => {
    expect(monthBounds("2027-03", 28)).toEqual({ first: "2027-03-01", next: "2027-03-29" });
  });
  it("dia 31 fecha no último dia dos meses menores", () => {
    expect(monthBounds("2026-11", 31)).toEqual({ first: "2026-11-01", next: "2026-12-01" });
    expect(monthBounds("2027-02", 31)).toEqual({ first: "2027-02-01", next: "2027-03-01" });
  });
  it("exceção: novembro fecha dia 30, demais no dia 10", () => {
    const closing = closingResolver(10, { "2026-11": 30 });
    expect(monthBounds("2026-11", closing)).toEqual({ first: "2026-10-11", next: "2026-12-01" });
    expect(monthBounds("2026-12", closing)).toEqual({ first: "2026-12-01", next: "2026-12-11" });
    expect(closingMonth("2026-11-25", closing)).toBe("2026-11");
    expect(closingMonth("2026-12-05", closing)).toBe("2026-12");
  });
});

describe("salário e descontos editáveis", () => {
  const pay = { salary: 3000, socialSecurityPct: 11, hazardPct: 20, foodAllowance: 100 };
  it("usa o salário, porcentagens e desconto escolhidos", () => {
    const result = calculateSalary(200, pay);
    expect(result.socialSecurity).toBeCloseTo(330);
    expect(result.hazardPay).toBeCloseTo(600);
    expect(result.total).toBeCloseTo(3000 - 330 + 600 - 100 + 200);
  });
  it("hora extra acompanha o salário editado (divisor 200)", () => {
    expect(calculateDay(weekday, { salary: 3000 }).value).toBeCloseTo(22.5);
    expect(calculateDay({ ...weekday, date: "2026-11-22" }, { salary: 3000 }).value).toBeCloseTo((620 / 60) * 30);
  });
});

describe("turno editável de segunda a sexta", () => {
  const shift = { start: "07:00", end: "16:00", lunchMinutes: 60 };
  it("conta extra antes do início e depois do fim do turno escolhido", () => {
    expect(calculateDay({ ...weekday, arrival: "06:30", departure: "16:45" }, { shift }).minutes).toBe(75);
    expect(calculateDay({ ...weekday, arrival: "07:00", departure: "16:00" }, { shift }).minutes).toBe(0);
  });
});

describe("dias de trabalho personalizados", () => {
  const shift = { start: "08:00", end: "17:20", lunchMinutes: 90, workDays: [1, 2, 3, 4, 5, 6] };
  it("sábado selecionado conta só o que passa do turno a 50%", () => {
    expect(calculateDay({ ...weekday, date: "2026-12-05", arrival: "06:26" }, { shift })).toEqual({ minutes: 94, rate: 50, value: 94 / 60 * HOURLY_50 });
  });
  it("sábado não selecionado conta o dia inteiro a 100% mesmo com opção antiga de 50%", () => {
    expect(calculateDay({ ...weekday, date: "2026-12-05" }, { shift: { ...shift, workDays: [1, 2, 3, 4, 5] }, saturdayMode: "50" })).toEqual({ minutes: 620, rate: 100, value: 620 / 60 * HOURLY_100 });
  });
  it("dia útil não selecionado conta inteiro a 100% sem descontar almoço", () => {
    expect(calculateDay(weekday, { shift: { ...shift, workDays: [2, 3, 4, 5] } }).minutes).toBe(620);
    expect(calculateDay(weekday, { shift: { ...shift, workDays: [2, 3, 4, 5] } }).rate).toBe(100);
  });
  it("domingo selecionado conta extras fora do turno a 50%", () => {
    expect(calculateDay({ ...weekday, date: "2026-12-06" }, { shift: { ...shift, workDays: [0] } }).rate).toBe(50);
    expect(calculateDay({ ...weekday, date: "2026-12-06" }, { shift: { ...shift, workDays: [0] } }).minutes).toBe(60);
  });
  it("feriado continua a 100% mesmo em dia de trabalho selecionado", () => {
    expect(calculateDay({ ...weekday, date: "2026-12-25" }, { shift }).rate).toBe(100);
    expect(calculateDay({ ...weekday, type: "feriado" }, { shift }).minutes).toBe(620);
  });
  it("todos os dias desligados contam trabalho a 100%", () => {
    expect(calculateDay(weekday, { shift: { ...shift, workDays: [] } }).rate).toBe(100);
  });
  it("divisor personalizado usa a mesma taxa nas horas calculadas", () => {
    expect(hourlyRates(3000, 150).h50).toBe(30);
    expect(calculateDay(weekday, { salary: 3000, divisor: 150 }).value).toBe(30);
  });
});
