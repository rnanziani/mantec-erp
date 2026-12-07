-- Precio de compra del neumático (N° Fuego) para reportes de costo/km.
-- No va en tbl_76: el costo es del activo, no del acta.
-- En DBeaver: Alt+X (Execute SQL Script). Idempotente.

ALTER TABLE public.tbl_31_neumatico
  ADD COLUMN IF NOT EXISTS precio_compra_31 numeric(14, 2) NULL;

ALTER TABLE public.tbl_31_neumatico
  DROP CONSTRAINT IF EXISTS chk_tbl_31_precio_compra;

ALTER TABLE public.tbl_31_neumatico
  ADD CONSTRAINT chk_tbl_31_precio_compra
  CHECK (precio_compra_31 IS NULL OR precio_compra_31 >= 0);

COMMENT ON COLUMN public.tbl_31_neumatico.precio_compra_31 IS
  'Costo de adquisición del neumático. Base para $/km = precio / (km_baja - km_montaje).';
