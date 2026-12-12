-- Baja de neumático: posición del plano y una foto por tipo de daño.
-- La foto es una por daño dentro del acta, no una por cada cubierta.
-- En DBeaver: Alt+X. Idempotente.

ALTER TABLE public.tbl_80_d_baja_neumatico
  ADD COLUMN IF NOT EXISTS idposicion_80 int4 NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_80_posicion') THEN
    ALTER TABLE public.tbl_80_d_baja_neumatico
      ADD CONSTRAINT fk_tbl_80_posicion
      FOREIGN KEY (idposicion_80) REFERENCES public.tbl_73_posicion_neumatico(idposicion_73);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tbl_80_posicion
  ON public.tbl_80_d_baja_neumatico (idposicion_80);

COMMENT ON COLUMN public.tbl_80_d_baja_neumatico.idposicion_80 IS
  'Posición del plano donde estaba la cubierta al darla de baja.';

CREATE TABLE IF NOT EXISTS public.tbl_81_foto_baja_dano (
  idfoto_81 serial4 NOT NULL,
  idtrazabilidad_81 int4 NOT NULL,
  iddano_neumatico_81 int4 NOT NULL,
  foto_archivo_81 varchar(180) NULL,
  foto_mini_81 varchar(180) NULL,
  foto_bytes_81 int4 NULL,
  foto_tipo_81 varchar(40) NULL,
  foto_en_81 timestamptz NULL,
  creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
  actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT pk_tbl_81_foto_baja PRIMARY KEY (idfoto_81),
  CONSTRAINT uk_tbl_81_acta_dano UNIQUE (idtrazabilidad_81, iddano_neumatico_81)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_81_acta') THEN
    ALTER TABLE public.tbl_81_foto_baja_dano
      ADD CONSTRAINT fk_tbl_81_acta
      FOREIGN KEY (idtrazabilidad_81) REFERENCES public.tbl_76_m_trazabilidad_neumatico(idtrazabilidad_76)
      ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_81_dano') THEN
    ALTER TABLE public.tbl_81_foto_baja_dano
      ADD CONSTRAINT fk_tbl_81_dano
      FOREIGN KEY (iddano_neumatico_81) REFERENCES public.tbl_74_tipo_dano_neumatico(iddano_neumatico_74);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tbl_81_acta
  ON public.tbl_81_foto_baja_dano (idtrazabilidad_81);

COMMENT ON TABLE public.tbl_81_foto_baja_dano IS
  'Una foto por tipo de daño de neumático dentro del acta. El archivo vive en el disco.';

SELECT COUNT(*) AS lineas_baja,
       COUNT(idposicion_80) AS con_posicion
FROM public.tbl_80_d_baja_neumatico;
