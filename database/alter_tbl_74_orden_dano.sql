-- Jerarquía de causas de daño de neumático.
-- orden_74 = 1 es el daño mayor. El número no se repite.
-- En DBeaver: Alt+X. Idempotente.
-- Solo completa el orden cuando la fila todavía no tiene uno.

ALTER TABLE public.tbl_74_tipo_dano_neumatico
  ADD COLUMN IF NOT EXISTS orden_74 int4 NULL;

UPDATE public.tbl_74_tipo_dano_neumatico t
SET orden_74 = v.orden
FROM (VALUES
  ('REVENTON', 1),
  ('SEPARACION', 2),
  ('CORTE', 3),
  ('PONCHADURA', 4),
  ('DESGASTE', 5)
) AS v(codigo, orden)
WHERE UPPER(BTRIM(t.codigo_74)) = v.codigo
  AND t.orden_74 IS NULL;

WITH faltantes AS (
  SELECT iddano_neumatico_74,
         ROW_NUMBER() OVER (ORDER BY codigo_74) AS n
  FROM public.tbl_74_tipo_dano_neumatico
  WHERE orden_74 IS NULL
),
base AS (
  SELECT COALESCE(MAX(orden_74), 0) AS max_orden
  FROM public.tbl_74_tipo_dano_neumatico
)
UPDATE public.tbl_74_tipo_dano_neumatico t
SET orden_74 = base.max_orden + faltantes.n
FROM faltantes, base
WHERE t.iddano_neumatico_74 = faltantes.iddano_neumatico_74;

ALTER TABLE public.tbl_74_tipo_dano_neumatico
  ALTER COLUMN orden_74 SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uk_tbl_74_orden') THEN
    ALTER TABLE public.tbl_74_tipo_dano_neumatico
      ADD CONSTRAINT uk_tbl_74_orden UNIQUE (orden_74);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tbl_74_orden') THEN
    ALTER TABLE public.tbl_74_tipo_dano_neumatico
      ADD CONSTRAINT chk_tbl_74_orden CHECK (orden_74 >= 1);
  END IF;
END $$;

COMMENT ON COLUMN public.tbl_74_tipo_dano_neumatico.orden_74 IS
  'Jerarquía del daño. 1 es el daño mayor.';

SELECT codigo_74, descripcion_74, orden_74, activo_74
FROM public.tbl_74_tipo_dano_neumatico
ORDER BY orden_74;
