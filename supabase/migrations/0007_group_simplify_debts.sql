-- Add per-group debt simplification toggle (enabled by default)
ALTER TABLE public.groups
ADD COLUMN IF NOT EXISTS simplify_debts BOOLEAN NOT NULL DEFAULT TRUE;
