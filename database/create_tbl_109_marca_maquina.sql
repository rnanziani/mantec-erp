-- Marcas de máquina (Volvo, Scania, M. Benz).
-- El repuesto dañado guarda el id de esta tabla, no un texto libre.
-- En DBeaver, sobre la base del ERP: Alt+X. Se puede ejecutar más de una vez.

CREATE TABLE IF NOT EXISTS public.tbl_109_marca_maquina (
    idmarca_maquina_109 serial4 NOT NULL,
    descripcion_109 varchar(40) NOT NULL,
    activo_109 bool DEFAULT true NOT NULL,
    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT pk_tbl_109_marca_maquina PRIMARY KEY (idmarca_maquina_109),
    CONSTRAINT chk_tbl_109_descripcion_no_vacia CHECK (TRIM(BOTH FROM descripcion_109) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_tbl_109_descripcion_ci
  ON public.tbl_109_marca_maquina (UPPER(TRIM(BOTH FROM descripcion_109)));

INSERT INTO public.tbl_109_marca_maquina (descripcion_109)
SELECT v.descripcion
FROM (VALUES ('VOLVO'), ('SCANIA'), ('M. BENZ')) AS v(descripcion)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tbl_109_marca_maquina m
  WHERE UPPER(TRIM(BOTH FROM m.descripcion_109)) = v.descripcion
);

ALTER TABLE public.tbl_57_repuesto_danado
  DROP COLUMN IF EXISTS marca_57;

ALTER TABLE public.tbl_57_repuesto_danado
  ADD COLUMN IF NOT EXISTS idmarca_57 int4 NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_57_marca_maquina'
  ) THEN
    ALTER TABLE public.tbl_57_repuesto_danado
      ADD CONSTRAINT fk_tbl_57_marca_maquina
      FOREIGN KEY (idmarca_57)
      REFERENCES public.tbl_109_marca_maquina (idmarca_maquina_109);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tbl_57_idmarca
  ON public.tbl_57_repuesto_danado (idmarca_57);
