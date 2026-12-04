-- Catálogo semáforo de presión de neumáticos (PSI).
-- Regla de negocio: solo Bueno / Malo (verde / rojo). No hay término medio (sin amarillo).
-- Distinto a tbl_100_profundidad (ahí sí hay Regular).
-- En DBeaver, sobre mantec-erp: Alt+X. Idempotente.

CREATE TABLE IF NOT EXISTS public.tbl_101_presion_neumaticos (
  id_presion_101 serial4 NOT NULL,
  color_101 varchar(20) NOT NULL,
  lim_max_101 numeric(6, 1) NOT NULL,
  lim_min_101 numeric(6, 1) NOT NULL,
  estado_101 varchar(40) NOT NULL,
  CONSTRAINT tbl_101_presion_neumaticos_pkey PRIMARY KEY (id_presion_101),
  CONSTRAINT uq_tbl_101_color UNIQUE (color_101),
  CONSTRAINT uq_tbl_101_estado UNIQUE (estado_101),
  CONSTRAINT chk_tbl_101_rango CHECK (lim_max_101 >= lim_min_101),
  CONSTRAINT chk_tbl_101_lim_min CHECK (lim_min_101 >= 0)
);

COMMENT ON TABLE public.tbl_101_presion_neumaticos IS
  'Semáforo de presión (PSI): solo Bueno (verde) o Malo (rojo). Sin rango Regular.';
COMMENT ON COLUMN public.tbl_101_presion_neumaticos.color_101 IS
  'Color del semáforo: verde o rojo (no hay amarillo en presión).';
COMMENT ON COLUMN public.tbl_101_presion_neumaticos.lim_max_101 IS
  'Límite superior inclusive del rango (PSI).';
COMMENT ON COLUMN public.tbl_101_presion_neumaticos.lim_min_101 IS
  'Límite inferior inclusive del rango (PSI).';
COMMENT ON COLUMN public.tbl_101_presion_neumaticos.estado_101 IS
  'Lectura asociada: Bueno o Malo.';

-- Seed (no duplica si ya existe el color)
INSERT INTO public.tbl_101_presion_neumaticos (
  color_101, lim_max_101, lim_min_101, estado_101
)
SELECT v.color, v.lim_max, v.lim_min, v.estado
FROM (
  VALUES
    ('verde'::varchar, 120.0::numeric, 105.0::numeric, 'Bueno'::varchar),
    ('rojo',           104.9,           90.0,           'Malo')
) AS v(color, lim_max, lim_min, estado)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tbl_101_presion_neumaticos t
  WHERE lower(trim(t.color_101)) = lower(trim(v.color))
);
