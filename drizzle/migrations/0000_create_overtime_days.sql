CREATE TABLE public.overtime_days (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 date date NOT NULL,
 arrival text NOT NULL,
 departure text NOT NULL,
 type text NOT NULL DEFAULT 'auto' CHECK (type IN ('auto','feriado','folga')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id, date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.overtime_days TO authenticated;
GRANT ALL ON public.overtime_days TO service_role;
ALTER TABLE public.overtime_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own days" ON public.overtime_days FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "insert own days" ON public.overtime_days FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "update own days" ON public.overtime_days FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "delete own days" ON public.overtime_days FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);