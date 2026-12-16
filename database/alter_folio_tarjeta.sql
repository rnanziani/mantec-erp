-- Folio impreso en la tarjeta física (ej. 234107).
-- No reemplaza folio_59 (RRD-año-correlativo) ni cod_alternador_19.
-- En DBeaver, sobre la base del ERP: Alt+X. Se puede ejecutar más de una vez.

ALTER TABLE public.tbl_60_d_recepcion_repuesto
  ADD COLUMN IF NOT EXISTS folio_tarjeta_60 varchar(20) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uk_tbl_60_folio_tarjeta
  ON public.tbl_60_d_recepcion_repuesto (folio_tarjeta_60)
  WHERE folio_tarjeta_60 IS NOT NULL;

ALTER TABLE public.tbl_19_alternador
  ADD COLUMN IF NOT EXISTS folio_tarjeta_19 varchar(20) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uk_tbl_19_folio_tarjeta
  ON public.tbl_19_alternador (folio_tarjeta_19)
  WHERE folio_tarjeta_19 IS NOT NULL;
