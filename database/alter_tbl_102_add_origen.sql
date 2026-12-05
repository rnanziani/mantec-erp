-- La tbl_102 ya existia sin origen_102.
-- En DBeaver: NO seleccionar texto, Alt+X.
-- Idempotente.

ALTER TABLE public.tbl_102_medicion_profundidad
  ADD COLUMN IF NOT EXISTS origen_102 varchar(20) DEFAULT 'bluetooth' NOT NULL;

ALTER TABLE public.tbl_102_medicion_profundidad
  DROP CONSTRAINT IF EXISTS chk_tbl_102_origen;

ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT chk_tbl_102_origen
  CHECK (origen_102 IN ('bluetooth', 'manual'));

COMMENT ON COLUMN public.tbl_102_medicion_profundidad.origen_102 IS
  'Origen de la lectura: bluetooth (dispositivo) o manual (plan B teclado/planilla).';

CREATE INDEX IF NOT EXISTS idx_tbl_102_origen
  ON public.tbl_102_medicion_profundidad (origen_102);
