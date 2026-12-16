-- Número impreso en la tarjeta física del expediente (ej. 234107).
-- No reemplaza folio_86 (EXP-año-correlativo).
-- En DBeaver, sobre la base del ERP: Alt+X. Se puede ejecutar más de una vez.

ALTER TABLE public.tbl_86_expediente_repuesto
  ADD COLUMN IF NOT EXISTS folio_tarjeta_86 varchar(20) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uk_tbl_86_folio_tarjeta
  ON public.tbl_86_expediente_repuesto (folio_tarjeta_86)
  WHERE folio_tarjeta_86 IS NOT NULL;
