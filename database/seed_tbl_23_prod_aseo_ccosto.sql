-- =============================================================================
-- Carga inicial tbl_23_prod_aseo_ccosto
-- Origen: filas mal ubicadas en tbl_11_maquina (casino, talleres, oficinas, etc.)
-- NO modifica ni borra public.tbl_11_maquina.
-- Idempotente: no duplica si ya existe misma descripción + empresa.
-- =============================================================================
-- Prerrequisito: ejecutar create_tbl_23_prod_aseo_ccosto.sql
--
-- Mapeo:
--   descripcion_11 → descripcion_23
--   estado_11      → estado_23
--   idempresa_11   → idempresa_23
-- =============================================================================

INSERT INTO public.tbl_23_prod_aseo_ccosto (descripcion_23, estado_23, idempresa_23)
SELECT v.descripcion_23, v.estado_23, v.idempresa_23
FROM (
  VALUES
    ('CASINO',                  true, 2),
    ('TALLER MELIPILLA',        true, 2),
    ('TALLER ESCOBAR WILLIMAS', true, 1),  -- texto tal cual en tbl_11 (typo WILLIMAS)
    ('LAVADORA DE BUSES',       true, 1),
    ('ASEO BUSES VAMOS',        true, 2),
    ('OFICINA TEMUCO',          true, 1),
    ('PERSONAL ASEO',           true, 1),
    ('PENSION DE VALDIVIA',     true, 1)
) AS v(descripcion_23, estado_23, idempresa_23)
WHERE NOT EXISTS (
  SELECT 1
    FROM public.tbl_23_prod_aseo_ccosto t
   WHERE t.idempresa_23 = v.idempresa_23
     AND upper(btrim(t.descripcion_23)) = upper(btrim(v.descripcion_23))
);

-- Verificación
-- SELECT id_prod_aseo_ccosto_23, descripcion_23, estado_23, idempresa_23
--   FROM public.tbl_23_prod_aseo_ccosto
--  ORDER BY idempresa_23, descripcion_23;
