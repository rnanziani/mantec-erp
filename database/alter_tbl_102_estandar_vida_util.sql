-- Congela en cada lectura el estándar del neumático y el % de vida útil.
-- El historial deja de recalcular con el estándar actual del padrón.
-- Las filas ya guardadas se completan con el estándar que el neumático tiene hoy,
-- porque esas lecturas no guardaron el estándar del día.
-- En DBeaver: abrir el archivo, NO seleccionar texto, Alt+X.
-- Idempotente.

ALTER TABLE public.tbl_102_medicion_profundidad
  ADD COLUMN IF NOT EXISTS profundidad_estandar_102 numeric(5, 1) NULL;

ALTER TABLE public.tbl_102_medicion_profundidad
  ADD COLUMN IF NOT EXISTS vida_util_pct_102 numeric(6, 1) NULL;

UPDATE public.tbl_102_medicion_profundidad m
SET
  profundidad_estandar_102 = n.profundidad_nueva_31,
  vida_util_pct_102 = ROUND((m.promedio_102 / n.profundidad_nueva_31) * 100, 1)
FROM public.tbl_31_neumatico n
WHERE n.id_neumatico_31 = m.idneumatico_102
  AND (m.profundidad_estandar_102 IS NULL OR m.vida_util_pct_102 IS NULL)
  AND n.profundidad_nueva_31 > 0
  AND m.promedio_102 IS NOT NULL;

ALTER TABLE public.tbl_102_medicion_profundidad
  ALTER COLUMN profundidad_estandar_102 SET NOT NULL;

ALTER TABLE public.tbl_102_medicion_profundidad
  ALTER COLUMN vida_util_pct_102 SET NOT NULL;

ALTER TABLE public.tbl_102_medicion_profundidad
  DROP CONSTRAINT IF EXISTS chk_tbl_102_profundidad_estandar;

ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT chk_tbl_102_profundidad_estandar
  CHECK (profundidad_estandar_102 > 0 AND profundidad_estandar_102 <= 40);

ALTER TABLE public.tbl_102_medicion_profundidad
  DROP CONSTRAINT IF EXISTS chk_tbl_102_vida_util_pct;

ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT chk_tbl_102_vida_util_pct
  CHECK (vida_util_pct_102 >= 0);

COMMENT ON COLUMN public.tbl_102_medicion_profundidad.profundidad_estandar_102 IS
  'Profundidad de nuevo (mm) del neumático al momento de la lectura. No se recalcula si después cambia el padrón.';

COMMENT ON COLUMN public.tbl_102_medicion_profundidad.vida_util_pct_102 IS
  'Porcentaje de vida útil grabado: promedio_102 / profundidad_estandar_102 * 100.';

SELECT
  COUNT(*) AS lecturas,
  COUNT(*) FILTER (WHERE profundidad_estandar_102 = 16.0) AS con_estandar_16,
  COUNT(*) FILTER (WHERE profundidad_estandar_102 = 18.0) AS con_estandar_18
FROM public.tbl_102_medicion_profundidad;
