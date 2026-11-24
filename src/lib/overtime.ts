export const SALARY = 2182.79;
export const HOURLY_50 = (SALARY / 200) * 1.5;
export const HOURLY_100 = (SALARY / 200) * 2;
export const HOLIDAYS = ["2026-01-01", "2026-02-16", "2026-02-17", "2026-04-03", "2026-04-21", "2026-05-01", "2026-06-04", "2026-09-07", "2026-11-02", "2026-11-15", "2026-11-20", "2026-12-25"];
export type DayType = "auto" | "feriado" | "folga";
export type DayInput = { date: string; arrival: string; departure: string; type: DayType };
export type DayRecord = DayInput & { id: string };

export function minutes(time: string) {
  const [hours = 0, mins = 0] = time.split(":").map(Number);
  return hours * 60 + mins;
}
export function calculateDay(day: DayInput) {
  if (day.type === "folga") return { minutes: 0, rate: 0, value: 0 };
  const start = minutes(day.arrival);
  const end = minutes(day.departure);
  if (end <= start) throw new Error("A saída deve ser depois da chegada, no mesmo dia.");
  const weekday = new Date(`${day.date}T12:00:00`).getDay();
  const restDay = weekday === 0 || weekday === 6;
  const fullRate = day.type === "feriado" || restDay || HOLIDAYS.includes(day.date);
  const overtime = fullRate
    ? end - start
    : Math.max(0, Math.min(end, 480) - start) + Math.max(0, end - Math.max(start, 1050));
  return { minutes: overtime, rate: fullRate ? 100 : 50, value: (overtime / 60) * (fullRate ? HOURLY_100 : HOURLY_50) };
}
export function formatMinutes(value: number) {
  return `${Math.floor(value / 60)}h${String(value % 60).padStart(2, "0")}`;
}
export function currency(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
export function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
export function monthBounds(month: string) {
  const [year = 2026, number = 1] = month.split("-").map(Number);
  const next = new Date(year, number, 1);
  return { first: `${month}-01`, next: `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01` };
}
export function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}