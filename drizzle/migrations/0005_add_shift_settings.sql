ALTER TABLE public.overtime_settings
  ADD COLUMN work_start TEXT NOT NULL DEFAULT '08:00' CHECK (work_start ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  ADD COLUMN work_end TEXT NOT NULL DEFAULT '17:20' CHECK (work_end ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  ADD COLUMN lunch_minutes INTEGER NOT NULL DEFAULT 90 CHECK (lunch_minutes BETWEEN 0 AND 600);