import { z } from "zod";
import type { ShiftSettings } from "./overtime";

export type AppTheme = "material" | "mint";
const shiftSchema = z.object({
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  lunchMinutes: z.number().int().min(0).max(600),
  workDays: z.array(z.number().int().min(0).max(6)).max(7),
}).refine((shift) => shift.end > shift.start);
const key = (owner: string) => `horas-extras:${owner}:personal-shift`;
export function readDeviceShift(owner: string): ShiftSettings | null {
  try {
    const raw = localStorage.getItem(key(owner));
    const result = shiftSchema.safeParse(raw ? JSON.parse(raw) : null);
    return result.success ? result.data : null;
  } catch { return null; }
}
export function saveDeviceShift(owner: string, shift: ShiftSettings) {
  const valid = shiftSchema.parse(shift);
  localStorage.setItem(key(owner), JSON.stringify(valid));
}
export function readTheme(): AppTheme {
  try { return localStorage.getItem("horas-extras:theme") === "mint" ? "mint" : "material"; }
  catch { return "material"; }
}
export function saveTheme(theme: AppTheme) { localStorage.setItem("horas-extras:theme", theme); }
export function readDivisor(owner: string) {
  try { const value = Number(localStorage.getItem(`horas-extras:${owner}:divisor`)); return value > 0 && value <= 744 ? value : 200; }
  catch { return 200; }
}
export function saveDivisor(owner: string, divisor: number) {
  if (!Number.isFinite(divisor) || divisor <= 0 || divisor > 744) throw new Error("Informe um divisor entre 1 e 744 horas.");
  localStorage.setItem(`horas-extras:${owner}:divisor`, String(divisor));
}