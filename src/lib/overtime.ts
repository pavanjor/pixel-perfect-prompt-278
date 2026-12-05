export const SALARY = 2182.79;
export const DEFAULT_DEPARTURE = "17:20";
export const FOOD_ALLOWANCE_DEDUCTION = 60;
export type PaySettings = { salary: number; socialSecurityPct: number; hazardPct: number; foodAllowance: number };
export const DEFAULT_PAY: PaySettings = { salary: SALARY, socialSecurityPct: 14, hazardPct: 30, foodAllowance: FOOD_ALLOWANCE_DEDUCTION };
/** Overtime hourly rates derived from the base salary (divisor 200h). */
export function hourlyRates(salary = SALARY, divisor = 200) { return { h50: (salary / divisor) * 1.5, h100: (salary / divisor) * 2 }; }
export function calculateSalary(overtime: number, pay: PaySettings = DEFAULT_PAY) {
  const base = pay.salary;
  const socialSecurity = base * pay.socialSecurityPct / 100;
  const hazardPay = base * pay.hazardPct / 100;
  const foodAllowance = pay.foodAllowance;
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
export type ShiftSettings = { start: string; end: string; lunchMinutes: number; workDays?: number[] };
export const DEFAULT_SHIFT: ShiftSettings = { start: "08:00", end: DEFAULT_DEPARTURE, lunchMinutes: 90 };
export type OvertimeSettings = { saturdayMode: SaturdayMode; closingDay: number; closingOverrides: Record<string, number>; pay?: PaySettings; shift?: ShiftSettings };
export const DEFAULT_CLOSING_DAY = 10;
export const DEFAULT_SATURDAY_MODE: SaturdayMode = "50";
export type GeoPoint = { latitude: number; longitude: number; accuracy: number | null };
export type DayInput = { date: string; arrival: string; departure: string; type: DayType; location?: GeoPoint | null | undefined };
export type DayRecord = DayInput & { id: string };

export function minutes(time: string) {
  const [hours = 0, mins = 0] = time.split(":").map(Number);
  return hours * 60 + mins;
}
export function calculateDay(day: DayInput, options: { saturdayMode?: SaturdayMode; salary?: number; divisor?: number; shift?: ShiftSettings | undefined } = {}) {
  const { h50, h100 } = hourlyRates(options.salary, options.divisor);
  if (day.type === "folga") return { minutes: 0, rate: 0, value: 0 };
  const start = minutes(day.arrival);
  const end = minutes(day.departure);
  if (end <= start) throw new Error("A saída deve ser depois da chegada, no mesmo dia.");
  const weekday = new Date(`${day.date}T12:00:00`).getDay();
  const customDays = options.shift?.workDays;
  const fullRate = day.type === "feriado" || HOLIDAYS.includes(day.date) || (customDays ? !customDays.includes(weekday) : weekday === 0);
  if (fullRate) {
    const overtime = end - start;
    return { minutes: overtime, rate: 100, value: (overtime / 60) * h100 };
  }
  if (weekday === 6 && !customDays) {
    const mode = options.saturdayMode ?? DEFAULT_SATURDAY_MODE;
    if (mode === "none") return { minutes: 0, rate: 0, value: 0 };
    const overtime = end - start;
    const rate = mode === "100" ? 100 : 50;
    return { minutes: overtime, rate, value: (overtime / 60) * (rate === 100 ? h100 : h50) };
  }
  const workStart = minutes(options.shift?.start ?? DEFAULT_SHIFT.start);
  const workEnd = minutes(options.shift?.end ?? DEFAULT_SHIFT.end);
  const overtime = Math.max(0, Math.min(end, workStart) - start) + Math.max(0, end - Math.max(start, workEnd));
  return { minutes: overtime, rate: 50, value: (overtime / 60) * h50 };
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
export type Closing = number | ((month: string) => number);
const shiftMonth = (month: string, delta: number) => {
  const [year = 2026, number = 1] = month.split("-").map(Number);
  const d = new Date(year, number - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
/** Closing day of a month, clamped to the month's length (31 in a 30-day month closes on the 30th). */
export function closingDayOf(month: string, closing: Closing = DEFAULT_CLOSING_DAY) {
  const [year = 2026, number = 1] = month.split("-").map(Number);
  const day = typeof closing === "number" ? closing : closing(month);
  return Math.min(Math.max(1, day), new Date(year, number, 0).getDate());
}
export function closingResolver(defaultDay: number, overrides: Record<string, number> = {}) {
  return (month: string) => overrides[month] ?? defaultDay;
}
const closingDate = (month: string, closing: Closing) => `${month}-${String(closingDayOf(month, closing)).padStart(2, "0")}`;
const dayAfter = (date: string) => ymd(new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + 1));
export function monthBounds(month: string, closing: Closing = DEFAULT_CLOSING_DAY) {
  return { first: dayAfter(closingDate(shiftMonth(month, -1), closing)), next: dayAfter(closingDate(month, closing)) };
}
export function closingMonth(date: string, closing: Closing = DEFAULT_CLOSING_DAY) {
  const month = date.slice(0, 7);
  if (date <= closingDate(month, closing)) return date < monthBounds(month, closing).first ? shiftMonth(month, -1) : month;
  return shiftMonth(month, 1);
}
export function periodLabel(month: string, closing: Closing = DEFAULT_CLOSING_DAY) {
  const { first } = monthBounds(month, closing);
  const format = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
  return `${format(first)} a ${format(closingDate(month, closing))}`;
}
export function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}