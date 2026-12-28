ALTER TABLE public.leads ADD COLUMN batch text;

CREATE INDEX leads_batch_active_idx ON public.leads (batch) WHERE deleted_at IS NULL;

UPDATE public.leads
SET batch = 'Batch 1 (Dec 28)'
WHERE deleted_at IS NULL
  AND notes LIKE 'Batch 1 (Dec 28)%';