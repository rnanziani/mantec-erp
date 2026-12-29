-- Congela en cada lectura de presión la presión óptima del neumático.
-- El historial deja de recalcular con la ficha actual del padrón.
-- Las filas ya guardadas se completan con la presión óptima que el neumático tiene hoy.
-- En DBeaver: abrir el archivo, NO seleccionar texto, Alt+X.
-- Idempotente.

ALTER TABLE public.tbl_103_medicion_presion
  ADD COLUMN IF NOT EXISTS presion_optima_103 numeric(6, 1) NULL;

UPDATE public.tbl_103_medicion_presion m
SET presion_optima_103 = n.presion_optima_31
FROM public.tbl_31_neumatico n
WHERE n.id_neumatico_31 = m.idneumatico_103
  AND m.presion_optima_103 IS NULL
  AND n.presion_optima_31 > 0;

ALTER TABLE public.tbl_103_medicion_presion
  ALTER COLUMN presion_optima_103 SET NOT NULL;

ALTER TABLE public.tbl_103_medicion_presion
  DROP CONSTRAINT IF EXISTS chk_tbl_103_presion_optima;

ALTER TABLE public.tbl_103_medicion_presion
  ADD CONSTRAINT chk_tbl_103_presion_optima
  CHECK (presion_optima_103 > 0 AND presion_optima_103 <= 200);

COMMENT ON COLUMN public.tbl_103_medicion_presion.presion_optima_103 IS
  'Presión óptima (PSI) del neumático al momento de la lectura. No se recalcula si después cambia el padrón.';

SELECT
  COUNT(*) AS lecturas,
  COUNT(*) FILTER (WHERE presion_optima_103 = 120.0) AS con_optima_120
FROM public.tbl_103_medicion_presion;
