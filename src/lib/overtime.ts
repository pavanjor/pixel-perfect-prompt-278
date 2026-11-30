export const SALARY = 2182.79;
export const DEFAULT_DEPARTURE = "17:20";
export const FOOD_ALLOWANCE_DEDUCTION = 60;
export function calculateSalary(overtime: number) {
  const base = SALARY;
  const socialSecurity = base * 0.14;
  const hazardPay = base * 0.30;
  const foodAllowance = FOOD_ALLOWANCE_DEDUCTION;
  return { base, socialSecurity, hazardPay, foodAllowance, overtime, total: base - socialSecurity + hazardPay - foodAllowance + overtime };
}
export function localTime(now = new Date()) {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}
export const HOURLY_50 = (SALARY / 200) * 1.5;
export const HOURLY_100 = (SALARY / 200) * 2;
export const HOLIDAYS = ["2026-01-01", "2026-02-16", "2026-02-17", "2026-04-03", "2026-04-21", "2026-05-01", "2026-06-04", "2026-09-07", "2026-11-02", "2026-11-15", "2026-11-20", "2026-12-25"];
export type DayType = "auto" | "feriado" | "folga";
export type SaturdayMode = "50" | "100" | "none";
export type OvertimeSettings = { saturdayMode: SaturdayMode; closingDay: number };
export const DEFAULT_CLOSING_DAY = 10;
export const DEFAULT_SATURDAY_MODE: SaturdayMode = "50";
export type DayInput = { date: string; arrival: string; departure: string; type: DayType };
export type DayRecord = DayInput & { id: string };

export function minutes(time: string) {
  const [hours = 0, mins = 0] = time.split(":").map(Number);
  return hours * 60 + mins;
}
export function calculateDay(day: DayInput, options: { saturdayMode?: SaturdayMode } = {}) {
  if (day.type === "folga") return { minutes: 0, rate: 0, value: 0 };
  const start = minutes(day.arrival);
  const end = minutes(day.departure);
  if (end <= start) throw new Error("A saída deve ser depois da chegada, no mesmo dia.");
  const weekday = new Date(`${day.date}T12:00:00`).getDay();
  const fullRate = day.type === "feriado" || weekday === 0 || HOLIDAYS.includes(day.date);
  if (fullRate) {
    const overtime = end - start;
    return { minutes: overtime, rate: 100, value: (overtime / 60) * HOURLY_100 };
  }
  if (weekday === 6) {
    const mode = options.saturdayMode ?? DEFAULT_SATURDAY_MODE;
    if (mode === "none") return { minutes: 0, rate: 0, value: 0 };
    const overtime = end - start;
    const rate = mode === "100" ? 100 : 50;
    return { minutes: overtime, rate, value: (overtime / 60) * (rate === 100 ? HOURLY_100 : HOURLY_50) };
  }
  const overtime = Math.max(0, Math.min(end, 480) - start) + Math.max(0, end - Math.max(start, 1040));
  return { minutes: overtime, rate: 50, value: (overtime / 60) * HOURLY_50 };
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
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function monthBounds(month: string, closingDay = DEFAULT_CLOSING_DAY) {
  const [year = 2026, number = 1] = month.split("-").map(Number);
  return { first: ymd(new Date(year, number - 2, closingDay + 1)), next: ymd(new Date(year, number - 1, closingDay + 1)) };
}
export function closingMonth(date: string, closingDay = DEFAULT_CLOSING_DAY) {
  if (Number(date.slice(8, 10)) <= closingDay) return date.slice(0, 7);
  const [year = 2026, number = 1] = date.split("-").map(Number);
  const next = new Date(year, number, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}
export function periodLabel(month: string, closingDay = DEFAULT_CLOSING_DAY) {
  const { first } = monthBounds(month, closingDay);
  const format = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
  return `${format(first)} a ${format(`${month}-${String(closingDay).padStart(2, "0")}`)}`;
}
export function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}