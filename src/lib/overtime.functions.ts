import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calculateDay, closingResolver, monthBounds, DEFAULT_PAY, DEFAULT_SHIFT, type DayRecord, type OvertimeSettings } from "./overtime";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const closingDaySchema = z.number().int().min(1).max(31);
const saturdayModeSchema = z.enum(["50", "100", "none"]);
const daySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((date) => {
    const parsed = new Date(`${date}T12:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  }, "Data inválida"),
  arrival: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  departure: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  type: z.enum(["auto", "feriado", "folga"]),
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().min(0).nullable() }).nullable().optional(),
});
const paySchema = z.object({ salary: z.number().min(0).max(1_000_000), socialSecurityPct: z.number().min(0).max(100), hazardPct: z.number().min(0).max(100), foodAllowance: z.number().min(0).max(1_000_000) });

type Db = { from: (table: string) => any };
async function loadSettings(supabase: Db, userId: string): Promise<OvertimeSettings> {
  const [settings, overrides] = await Promise.all([
    supabase.from("overtime_settings").select("saturday_mode,closing_day,salary,social_security_pct,hazard_pct,food_allowance,work_start,work_end,lunch_minutes").eq("user_id", userId).maybeSingle(),
    supabase.from("overtime_closing_overrides").select("month,closing_day").eq("user_id", userId),
  ]);
  if (settings.error || overrides.error) throw new Error("Não foi possível carregar a configuração.");
  const closingOverrides: Record<string, number> = {};
  for (const row of (overrides.data ?? []) as { month: string; closing_day: number }[]) closingOverrides[row.month] = row.closing_day;
  return { saturdayMode: saturdayModeSchema.parse(settings.data?.saturday_mode ?? "50"), closingDay: closingDaySchema.parse(settings.data?.closing_day ?? 10), closingOverrides, pay: settings.data ? {
    salary: Number(settings.data.salary), socialSecurityPct: Number(settings.data.social_security_pct), hazardPct: Number(settings.data.hazard_pct), foodAllowance: Number(settings.data.food_allowance),
  } : { ...DEFAULT_PAY }, shift: settings.data ? { start: settings.data.work_start, end: settings.data.work_end, lunchMinutes: Number(settings.data.lunch_minutes) } : { ...DEFAULT_SHIFT } };
}
async function periodBounds(supabase: Db, userId: string, month: string) {
  const settings = await loadSettings(supabase, userId);
  return monthBounds(month, closingResolver(settings.closingDay, settings.closingOverrides));
}

export const getSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OvertimeSettings> => loadSettings(context.supabase as unknown as Db, context.userId));

export const saveClosingOverride = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ month: monthSchema, closingDay: closingDaySchema.nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const table = context.supabase.from("overtime_closing_overrides");
    const { error } = data.closingDay === null
      ? await table.delete().eq("user_id", context.userId).eq("month", data.month)
      : await table.upsert({ user_id: context.userId, month: data.month, closing_day: data.closingDay }, { onConflict: "user_id,month" });
    if (error) throw new Error("Não foi possível salvar o fechamento deste mês.");
    return { success: true };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ saturdayMode: saturdayModeSchema, closingDay: closingDaySchema }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("overtime_settings")
      .upsert({ user_id: context.userId, saturday_mode: data.saturdayMode, closing_day: data.closingDay, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw new Error("Não foi possível salvar a configuração.");
    return { success: true };
  });

export const savePay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => paySchema.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("overtime_settings").upsert({ user_id: context.userId, salary: data.salary, social_security_pct: data.socialSecurityPct, hazard_pct: data.hazardPct, food_allowance: data.foodAllowance, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw new Error("Não foi possível salvar o salário.");
    return { success: true };
  });

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const saveShift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ start: timeSchema, end: timeSchema, lunchMinutes: z.number().int().min(0).max(600) }).refine((v) => v.end > v.start, "A saída deve ser depois do início.").parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("overtime_settings").upsert({ user_id: context.userId, work_start: data.start, work_end: data.end, lunch_minutes: data.lunchMinutes, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw new Error("Não foi possível salvar o turno.");
    return { success: true };
  });

export const listDays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { month: string }) => ({ month: monthSchema.parse(input.month) }))
  .handler(async ({ data, context }): Promise<DayRecord[]> => {
    const bounds = await periodBounds(context.supabase as unknown as Db, context.userId, data.month);
    const { data: days, error } = await context.supabase.from("overtime_days")
      .select("id,date,arrival,departure,type,latitude,longitude,location_accuracy").eq("user_id", context.userId)
      .gte("date", bounds.first).lt("date", bounds.next).order("date", { ascending: false });
    if (error) throw new Error("Não foi possível carregar seus dias. Tente novamente.");
    return (days ?? []).map(({ latitude, longitude, location_accuracy, ...day }) => ({ ...day, type: daySchema.shape.type.parse(day.type),
      location: latitude !== null && longitude !== null ? { latitude, longitude, accuracy: location_accuracy } : null }));
  });

export const saveDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => daySchema.parse(input))
  .handler(async ({ data, context }) => {
    calculateDay(data);
    const { error } = await context.supabase.from("overtime_days")
      .upsert({ date: data.date, arrival: data.arrival, departure: data.departure, type: data.type, user_id: context.userId,
        latitude: data.location?.latitude ?? null, longitude: data.location?.longitude ?? null, location_accuracy: data.location?.accuracy ?? null }, { onConflict: "user_id,date" });
    if (error) throw new Error("Não foi possível salvar o dia. Tente novamente.");
    return { success: true };
  });

export const deleteDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("overtime_days").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível excluir o dia. Tente novamente.");
    return { success: true };
  });

export const clearMonth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { month: string }) => ({ month: monthSchema.parse(input.month) }))
  .handler(async ({ data, context }) => {
    const bounds = await periodBounds(context.supabase as unknown as Db, context.userId, data.month);
    const { error } = await context.supabase.from("overtime_days").delete().eq("user_id", context.userId)
      .gte("date", bounds.first).lt("date", bounds.next);
    if (error) throw new Error("Não foi possível limpar o mês. Tente novamente.");
    return { success: true };
  });