-- OFICINA VAMOS 04 y OFICINA VAMOS 13 en el catálogo de aseo.
-- El combo de asignación lee tbl_23, no tbl_45.
-- La empresa se toma de ASEO BUSES VAMOS, que ya está en este catálogo.
-- En DBeaver: abrir el archivo, NO seleccionar texto, Alt+X.
-- Idempotente: no duplica la misma descripción en la misma empresa.

INSERT INTO public.tbl_23_prod_aseo_ccosto (descripcion_23, estado_23, idempresa_23)
SELECT v.descripcion_23, true, ref.idempresa_23
FROM (
  VALUES
    ('OFICINA VAMOS 04'),
    ('OFICINA VAMOS 13')
) AS v(descripcion_23)
CROSS JOIN (
  SELECT idempresa_23
  FROM public.tbl_23_prod_aseo_ccosto
  WHERE upper(btrim(descripcion_23)) = 'ASEO BUSES VAMOS'
  ORDER BY id_prod_aseo_ccosto_23
  LIMIT 1
) AS ref
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tbl_23_prod_aseo_ccosto t
  WHERE t.idempresa_23 = ref.idempresa_23
    AND upper(btrim(t.descripcion_23)) = upper(btrim(v.descripcion_23))
);

UPDATE public.tbl_23_prod_aseo_ccosto
SET estado_23 = true
WHERE upper(btrim(descripcion_23)) IN ('OFICINA VAMOS 04', 'OFICINA VAMOS 13')
  AND estado_23 IS DISTINCT FROM true;

SELECT id_prod_aseo_ccosto_23, descripcion_23, estado_23, idempresa_23
FROM public.tbl_23_prod_aseo_ccosto
WHERE upper(btrim(descripcion_23)) IN (
  'OFICINA VAMOS 04',
  'OFICINA VAMOS 13',
  'ASEO BUSES VAMOS'
)
ORDER BY descripcion_23;
