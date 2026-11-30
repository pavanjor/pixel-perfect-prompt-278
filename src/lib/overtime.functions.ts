import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calculateDay, monthBounds, type DayRecord, type OvertimeSettings } from "./overtime";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const closingDaySchema = z.number().int().min(1).max(28);
const saturdayModeSchema = z.enum(["50", "100", "none"]);
const daySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((date) => {
    const parsed = new Date(`${date}T12:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  }, "Data inválida"),
  arrival: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  departure: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  type: z.enum(["auto", "feriado", "folga"]),
});

export const getSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OvertimeSettings> => {
    const { data, error } = await context.supabase.from("overtime_settings")
      .select("saturday_mode,closing_day").eq("user_id", context.userId).maybeSingle();
    if (error) throw new Error("Não foi possível carregar a configuração.");
    return { saturdayMode: saturdayModeSchema.parse(data?.saturday_mode ?? "50"), closingDay: closingDaySchema.parse(data?.closing_day ?? 10) };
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

export const listDays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { month: string; closingDay: number }) => ({ month: monthSchema.parse(input.month), closingDay: closingDaySchema.parse(input.closingDay) }))
  .handler(async ({ data, context }): Promise<DayRecord[]> => {
    const bounds = monthBounds(data.month, data.closingDay);
    const { data: days, error } = await context.supabase.from("overtime_days")
      .select("id,date,arrival,departure,type").eq("user_id", context.userId)
      .gte("date", bounds.first).lt("date", bounds.next).order("date", { ascending: false });
    if (error) throw new Error("Não foi possível carregar seus dias. Tente novamente.");
    return (days ?? []).map((day) => ({ ...day, type: daySchema.shape.type.parse(day.type) }));
  });

export const saveDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => daySchema.parse(input))
  .handler(async ({ data, context }) => {
    calculateDay(data);
    const { error } = await context.supabase.from("overtime_days")
      .upsert({ ...data, user_id: context.userId }, { onConflict: "user_id,date" });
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
  .inputValidator((input: { month: string; closingDay: number }) => ({ month: monthSchema.parse(input.month), closingDay: closingDaySchema.parse(input.closingDay) }))
  .handler(async ({ data, context }) => {
    const bounds = monthBounds(data.month, data.closingDay);
    const { error } = await context.supabase.from("overtime_days").delete().eq("user_id", context.userId)
      .gte("date", bounds.first).lt("date", bounds.next);
    if (error) throw new Error("Não foi possível limpar o mês. Tente novamente.");
    return { success: true };
  });