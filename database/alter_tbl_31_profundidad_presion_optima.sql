-- Referencia de fábrica por neumático: profundidad de nuevo (mm) y presión óptima (PSI).
-- Sirve de base para los indicadores; no reemplaza las mediciones de inspección.
-- Defaults actuales de flota: 16 mm y 120 PSI. Algunos modelos pueden tener 18 mm.
-- En DBeaver: Alt+X. Idempotente.

ALTER TABLE public.tbl_31_neumatico
  ADD COLUMN IF NOT EXISTS profundidad_nueva_31 numeric(5, 1) NOT NULL DEFAULT 16.0;

ALTER TABLE public.tbl_31_neumatico
  ADD COLUMN IF NOT EXISTS presion_optima_31 numeric(6, 1) NOT NULL DEFAULT 120.0;

ALTER TABLE public.tbl_31_neumatico
  DROP CONSTRAINT IF EXISTS chk_tbl_31_profundidad_nueva;

ALTER TABLE public.tbl_31_neumatico
  ADD CONSTRAINT chk_tbl_31_profundidad_nueva
  CHECK (profundidad_nueva_31 > 0 AND profundidad_nueva_31 <= 40);

ALTER TABLE public.tbl_31_neumatico
  DROP CONSTRAINT IF EXISTS chk_tbl_31_presion_optima;

ALTER TABLE public.tbl_31_neumatico
  ADD CONSTRAINT chk_tbl_31_presion_optima
  CHECK (presion_optima_31 > 0 AND presion_optima_31 <= 200);

COMMENT ON COLUMN public.tbl_31_neumatico.profundidad_nueva_31 IS
  'Profundidad de banda del neumático nuevo (mm). Base para indicadores de desgaste.';

COMMENT ON COLUMN public.tbl_31_neumatico.presion_optima_31 IS
  'Presión óptima de trabajo (PSI). Base para indicadores de presión.';

-- Backfill explícito por si alguna fila quedó sin valor en una corrida previa.
UPDATE public.tbl_31_neumatico
SET profundidad_nueva_31 = 16.0
WHERE profundidad_nueva_31 IS NULL;

UPDATE public.tbl_31_neumatico
SET presion_optima_31 = 120.0
WHERE presion_optima_31 IS NULL;

SELECT
  COUNT(*) AS total,
  COUNT(*) FILTER (WHERE profundidad_nueva_31 = 16.0) AS con_16mm,
  COUNT(*) FILTER (WHERE profundidad_nueva_31 = 18.0) AS con_18mm,
  COUNT(*) FILTER (WHERE presion_optima_31 = 120.0) AS con_120psi
FROM public.tbl_31_neumatico;
