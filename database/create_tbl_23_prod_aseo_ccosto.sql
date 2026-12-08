-- =============================================================================
-- tbl_23_prod_aseo_ccosto
-- Catálogo de códigos de producción / aseo / centro de costo (AAAA-01 .. AAAA-07).
-- NO modifica public.tbl_11_maquina.
-- Migración de filas desde tbl_11: pendiente (usuario entrega el listado).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.tbl_23_prod_aseo_ccosto (
  id_prod_aseo_ccosto_23 serial4 NOT NULL,
  descripcion_23 varchar(120) NOT NULL,
  estado_23 bool DEFAULT true NOT NULL,
  idempresa_23 int4 NOT NULL,
  CONSTRAINT tbl_23_prod_aseo_ccosto_pkey PRIMARY KEY (id_prod_aseo_ccosto_23),
  CONSTRAINT tbl_23_prod_aseo_ccosto_descripcion_23_not_null CHECK (descripcion_23 IS NOT NULL),
  CONSTRAINT tbl_23_prod_aseo_ccosto_idempresa_23_not_null CHECK (idempresa_23 IS NOT NULL)
);

-- Una misma descripción no se repite dentro de la misma empresa
CREATE UNIQUE INDEX IF NOT EXISTS uq_tbl_23_prod_aseo_ccosto_emp_desc
  ON public.tbl_23_prod_aseo_ccosto (idempresa_23, upper(btrim(descripcion_23)));

CREATE INDEX IF NOT EXISTS idx_tbl_23_prod_aseo_ccosto_empresa
  ON public.tbl_23_prod_aseo_ccosto (idempresa_23);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_23_prod_aseo_ccosto_empresa'
  ) THEN
    ALTER TABLE public.tbl_23_prod_aseo_ccosto
      ADD CONSTRAINT fk_tbl_23_prod_aseo_ccosto_empresa
      FOREIGN KEY (idempresa_23)
      REFERENCES public.tbl_15_empresas (idempresa_15)
      ON DELETE RESTRICT
      ON UPDATE CASCADE;
  END IF;
END $$;

COMMENT ON TABLE public.tbl_23_prod_aseo_ccosto IS
  'Códigos prod/aseo/ccosto (p.ej. AAAA-01..AAAA-07). Separado de tbl_11_maquina.';
COMMENT ON COLUMN public.tbl_23_prod_aseo_ccosto.descripcion_23 IS
  'Texto del ítem (código AAAA-0N y/o nombre legible, según carga).';
COMMENT ON COLUMN public.tbl_23_prod_aseo_ccosto.estado_23 IS
  'true = activo; false = inactivo.';
