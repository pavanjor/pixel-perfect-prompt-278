ALTER TABLE public.overtime_settings DROP CONSTRAINT IF EXISTS overtime_settings_closing_day_check;
ALTER TABLE public.overtime_settings ADD CONSTRAINT overtime_settings_closing_day_range CHECK (closing_day BETWEEN 1 AND 31);
CREATE TABLE public.overtime_closing_overrides (
  user_id UUID NOT NULL,
  month TEXT NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, month)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.overtime_closing_overrides TO authenticated;
GRANT ALL ON public.overtime_closing_overrides TO service_role;
ALTER TABLE public.overtime_closing_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage closing overrides" ON public.overtime_closing_overrides FOR ALL TO authenticated
USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);