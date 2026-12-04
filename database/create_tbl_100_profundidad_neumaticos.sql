-- Catálogo semáforo de profundidad de neumáticos (mm).
-- Fuente: rangos verde / amarillo / rojo (Bueno / Regular / Malo).
-- En DBeaver, sobre mantec-erp: Alt+X. Idempotente.

CREATE TABLE IF NOT EXISTS public.tbl_100_profundidad_neumaticos (
  id_profundidad_100 serial4 NOT NULL,
  color_100 varchar(20) NOT NULL,
  lim_max_100 numeric(5, 1) NOT NULL,
  lim_min_100 numeric(5, 1) NOT NULL,
  estado_100 varchar(40) NOT NULL,
  CONSTRAINT tbl_100_profundidad_neumaticos_pkey PRIMARY KEY (id_profundidad_100),
  CONSTRAINT uq_tbl_100_color UNIQUE (color_100),
  CONSTRAINT uq_tbl_100_estado UNIQUE (estado_100),
  CONSTRAINT chk_tbl_100_rango CHECK (lim_max_100 >= lim_min_100),
  CONSTRAINT chk_tbl_100_lim_min CHECK (lim_min_100 >= 0)
);

COMMENT ON TABLE public.tbl_100_profundidad_neumaticos IS
  'Semáforo de profundidad (mm): rangos por color para clasificar el estado del neumático.';
COMMENT ON COLUMN public.tbl_100_profundidad_neumaticos.color_100 IS
  'Color del semáforo: verde, amarillo, rojo.';
COMMENT ON COLUMN public.tbl_100_profundidad_neumaticos.lim_max_100 IS
  'Límite superior inclusive del rango (mm).';
COMMENT ON COLUMN public.tbl_100_profundidad_neumaticos.lim_min_100 IS
  'Límite inferior inclusive del rango (mm).';
COMMENT ON COLUMN public.tbl_100_profundidad_neumaticos.estado_100 IS
  'Lectura asociada: Bueno, Regular, Malo.';

-- Seed (no duplica si ya existe el color)
INSERT INTO public.tbl_100_profundidad_neumaticos (
  color_100, lim_max_100, lim_min_100, estado_100
)
SELECT v.color, v.lim_max, v.lim_min, v.estado
FROM (
  VALUES
    ('verde'::varchar, 16.0::numeric, 8.0::numeric, 'Bueno'::varchar),
    ('amarillo',       7.9,           3.0,          'Regular'),
    ('rojo',           2.9,           0.0,          'Malo')
) AS v(color, lim_max, lim_min, estado)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tbl_100_profundidad_neumaticos t
  WHERE lower(trim(t.color_100)) = lower(trim(v.color))
);
