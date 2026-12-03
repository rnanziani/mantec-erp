-- Ficha técnica de máquina (flota buses)
-- Fuente: bd_maq.xlsx (Fabricante, Modelo, Chasis, Motor, Tipo, Carrocería, Año)
-- Idempotente: solo agrega columnas si no existen.

ALTER TABLE public.tbl_11_maquina
  ADD COLUMN IF NOT EXISTS fabricante_11 varchar(80) NULL,
  ADD COLUMN IF NOT EXISTS modelo_11 varchar(80) NULL,
  ADD COLUMN IF NOT EXISTS nrochasis_11 varchar(40) NULL,
  ADD COLUMN IF NOT EXISTS nromotor_11 varchar(40) NULL,
  ADD COLUMN IF NOT EXISTS tipo_11 varchar(40) NULL,
  ADD COLUMN IF NOT EXISTS carroceria_11 varchar(80) NULL,
  ADD COLUMN IF NOT EXISTS anofabricacion_11 int4 NULL;

COMMENT ON COLUMN public.tbl_11_maquina.fabricante_11 IS 'Fabricante del chasis/motor (Volvo, Scania, Mercedes Benz, etc.)';
COMMENT ON COLUMN public.tbl_11_maquina.modelo_11 IS 'Modelo (B450 R, K400, O 500 RSD, etc.)';
COMMENT ON COLUMN public.tbl_11_maquina.nrochasis_11 IS 'Número de chasis / VIN';
COMMENT ON COLUMN public.tbl_11_maquina.nromotor_11 IS 'Número de motor';
COMMENT ON COLUMN public.tbl_11_maquina.tipo_11 IS 'Configuración interior (Cama, Semi cama, Premium, Ejecutivo, Mixto)';
COMMENT ON COLUMN public.tbl_11_maquina.carroceria_11 IS 'Marca de carrocería (Busscar, Marcopolo, Modasa, etc.)';
COMMENT ON COLUMN public.tbl_11_maquina.anofabricacion_11 IS 'Año de fabricación';
