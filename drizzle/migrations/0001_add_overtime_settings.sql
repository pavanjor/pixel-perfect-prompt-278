CREATE TABLE public.overtime_settings (
  user_id UUID PRIMARY KEY,
  saturday_mode TEXT NOT NULL DEFAULT '50' CHECK (saturday_mode IN ('50', '100', 'none')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.overtime_settings TO authenticated;
GRANT ALL ON public.overtime_settings TO service_role;

ALTER TABLE public.overtime_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own overtime settings"
ON public.overtime_settings
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);