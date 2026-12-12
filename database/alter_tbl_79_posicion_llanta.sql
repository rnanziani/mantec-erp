-- Posición de la llanta en el acta de trazabilidad.
-- Indica de qué lugar del bus sale o en qué lugar se instala (P1-P9).
-- En DBeaver: Alt+X. Idempotente.
-- Las líneas antiguas pueden quedar sin posición hasta que se vuelvan a cargar.

ALTER TABLE public.tbl_79_d_llanta_trazabilidad
  ADD COLUMN IF NOT EXISTS idposicion_79 int4 NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_79_posicion') THEN
    ALTER TABLE public.tbl_79_d_llanta_trazabilidad
      ADD CONSTRAINT fk_tbl_79_posicion
      FOREIGN KEY (idposicion_79) REFERENCES public.tbl_73_posicion_neumatico (idposicion_73);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tbl_79_posicion
  ON public.tbl_79_d_llanta_trazabilidad (idposicion_79);

COMMENT ON COLUMN public.tbl_79_d_llanta_trazabilidad.idposicion_79 IS
  'Posición del bus (tbl_73) de donde sale la llanta o donde se instala.';

SELECT COUNT(*) AS lineas_llanta,
       COUNT(idposicion_79) AS con_posicion
FROM public.tbl_79_d_llanta_trazabilidad;
