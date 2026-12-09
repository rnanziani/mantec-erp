-- =============================================================================
-- tbl_10_productoaseo: flag para asignación por centro de costo
-- enuso_10           → productos visibles en asignación por MÁQUINA
-- en_uso_ccosto_10   → productos visibles en asignación por CENTRO DE COSTO
-- Default false: no aparecen en ccosto hasta marcarlos en el mantenedor.
-- En DBeaver: Alt+X. Idempotente.
-- =============================================================================

ALTER TABLE public.tbl_10_productoaseo
  ADD COLUMN IF NOT EXISTS en_uso_ccosto_10 bool DEFAULT false NOT NULL;

COMMENT ON COLUMN public.tbl_10_productoaseo.en_uso_ccosto_10 IS
  'true = mostrar en Asignación Productos Aseo por Centro de Costo. Independiente de enuso_10.';

CREATE INDEX IF NOT EXISTS idx_productoaseo_en_uso_ccosto
  ON public.tbl_10_productoaseo (en_uso_ccosto_10);

-- Verificación
-- SELECT idproductoaseo_10, productoaseo_10, enuso_10, en_uso_ccosto_10
--   FROM tbl_10_productoaseo
--  ORDER BY orden_10 NULLS LAST, productoaseo_10;
