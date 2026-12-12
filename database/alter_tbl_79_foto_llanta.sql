-- Foto de la llanta dañada en el acta de trazabilidad.
-- El archivo vive en el disco; aquí solo queda la ficha.
-- En DBeaver: Alt+X. Idempotente.

ALTER TABLE public.tbl_79_d_llanta_trazabilidad
  ADD COLUMN IF NOT EXISTS foto_archivo_79 varchar(180) NULL;

ALTER TABLE public.tbl_79_d_llanta_trazabilidad
  ADD COLUMN IF NOT EXISTS foto_mini_79 varchar(180) NULL;

ALTER TABLE public.tbl_79_d_llanta_trazabilidad
  ADD COLUMN IF NOT EXISTS foto_bytes_79 int4 NULL;

ALTER TABLE public.tbl_79_d_llanta_trazabilidad
  ADD COLUMN IF NOT EXISTS foto_tipo_79 varchar(40) NULL;

ALTER TABLE public.tbl_79_d_llanta_trazabilidad
  ADD COLUMN IF NOT EXISTS foto_en_79 timestamptz NULL;

COMMENT ON COLUMN public.tbl_79_d_llanta_trazabilidad.foto_archivo_79 IS
  'Ruta relativa de la foto de la llanta dañada, bajo UPLOAD_DIR.';
COMMENT ON COLUMN public.tbl_79_d_llanta_trazabilidad.foto_mini_79 IS
  'Ruta relativa de la miniatura usada en pantalla y en el PDF.';

SELECT COUNT(*) AS lineas_llanta,
       COUNT(foto_archivo_79) AS con_foto
FROM public.tbl_79_d_llanta_trazabilidad;
