-- Agrega posición (tbl_73) a las mediciones para historial aunque el neumático rote.
-- En DBeaver: Alt+X. Idempotente.

ALTER TABLE public.tbl_102_medicion_profundidad
  ADD COLUMN IF NOT EXISTS idposicion_102 int4 NULL;

ALTER TABLE public.tbl_103_medicion_presion
  ADD COLUMN IF NOT EXISTS idposicion_103 int4 NULL;

COMMENT ON COLUMN public.tbl_102_medicion_profundidad.idposicion_102 IS
  'Posición al momento de la lectura (FK tbl_73). Fase 1: tren delantero L1/R1.';
COMMENT ON COLUMN public.tbl_103_medicion_presion.idposicion_103 IS
  'Posición al momento de la lectura (FK tbl_73). Fase 1: tren delantero L1/R1.';

CREATE INDEX IF NOT EXISTS idx_tbl_102_posicion
  ON public.tbl_102_medicion_profundidad (idposicion_102);
CREATE INDEX IF NOT EXISTS idx_tbl_103_posicion
  ON public.tbl_103_medicion_presion (idposicion_103);

ALTER TABLE public.tbl_102_medicion_profundidad DROP CONSTRAINT IF EXISTS fk_tbl_102_posicion;
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT fk_tbl_102_posicion
  FOREIGN KEY (idposicion_102) REFERENCES public.tbl_73_posicion_neumatico (idposicion_73)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_103_medicion_presion DROP CONSTRAINT IF EXISTS fk_tbl_103_posicion;
ALTER TABLE public.tbl_103_medicion_presion
  ADD CONSTRAINT fk_tbl_103_posicion
  FOREIGN KEY (idposicion_103) REFERENCES public.tbl_73_posicion_neumatico (idposicion_73)
  ON DELETE RESTRICT ON UPDATE CASCADE;
