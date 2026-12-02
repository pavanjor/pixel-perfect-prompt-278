import { beforeEach, describe, expect, it } from "vitest";
import { flushQueue, periodDays, queueOp, readQueue, storePeriod } from "./offline-store";

const day = { date: "2026-12-01", arrival: "07:00", departure: "17:20", type: "auto" as const };
describe("registros sem internet", () => {
  beforeEach(() => localStorage.clear());
  it("guarda o dia no celular e mostra no período", () => {
    queueOp("u", { kind: "save", day });
    expect(periodDays("u", "2026-11-11", "2026-12-11").map((d) => d.date)).toEqual(["2026-12-01"]);
    expect(readQueue("u")).toHaveLength(1);
  });
  it("mantém o dia pendente quando chegam dados do servidor", () => {
    queueOp("u", { kind: "save", day });
    storePeriod("u", "2026-11-11", "2026-12-11", []);
    expect(periodDays("u", "2026-11-11", "2026-12-11")).toHaveLength(1);
  });
  it("excluir um dia ainda não enviado apenas cancela o envio", () => {
    queueOp("u", { kind: "save", day });
    queueOp("u", { kind: "delete", id: "offline-2026-12-01", date: day.date });
    expect(readQueue("u")).toHaveLength(0);
    expect(periodDays("u", "2026-11-11", "2026-12-11")).toHaveLength(0);
  });
  it("envia em ordem e para na primeira falha sem perder nada", async () => {
    queueOp("u", { kind: "save", day });
    queueOp("u", { kind: "save", day: { ...day, date: "2026-12-02" } });
    let calls = 0;
    await expect(flushQueue("u", async () => { calls += 1; if (calls === 2) throw new TypeError("offline"); })).rejects.toThrow();
    expect(readQueue("u")).toHaveLength(1);
    expect(await flushQueue("u", async () => undefined)).toBe(1);
    expect(readQueue("u")).toHaveLength(0);
  });
});
