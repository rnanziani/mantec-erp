-- Lectura de profundidad por neumatico (Bluetooth / pistola).
-- Convencion ERP: tbl_102_* / campos *_102.
-- En DBeaver: abrir el archivo, NO seleccionar texto, Alt+X (Execute SQL Script).
-- Idempotente (se puede re-ejecutar).

CREATE TABLE IF NOT EXISTS public.tbl_102_medicion_profundidad (
  idmedicion_102 serial4 NOT NULL,
  idmaquina_102 int4 NOT NULL,
  km_maquina_102 numeric(12, 1) DEFAULT 0 NOT NULL,
  idneumatico_102 int4 NOT NULL,
  idposicion_102 int4 NULL,
  cod_neumatico_leido_102 varchar(40) NULL,
  payload_bluetooth_102 jsonb NULL,
  idconductor_102 int4 NOT NULL,
  idtecnico_102 int4 NOT NULL,
  fecha_102 date DEFAULT CURRENT_DATE NOT NULL,
  hora_102 time DEFAULT CURRENT_TIME NOT NULL,
  origen_102 varchar(20) DEFAULT 'bluetooth' NOT NULL,
  cantidad_surcos_102 int2 DEFAULT 4 NOT NULL,
  surco1_102 numeric(5, 1) NULL,
  surco2_102 numeric(5, 1) NULL,
  surco3_102 numeric(5, 1) NULL,
  surco4_102 numeric(5, 1) NULL,
  surco5_102 numeric(5, 1) NULL,
  promedio_102 numeric(5, 1) GENERATED ALWAYS AS (
    CASE cantidad_surcos_102
      WHEN 3 THEN ROUND((surco1_102 + surco2_102 + surco3_102) / 3.0, 1)
      WHEN 4 THEN ROUND((surco1_102 + surco2_102 + surco3_102 + surco4_102) / 4.0, 1)
      WHEN 5 THEN ROUND((surco1_102 + surco2_102 + surco3_102 + surco4_102 + surco5_102) / 5.0, 1)
      ELSE NULL
    END
  ) STORED,
  profundidad_estandar_102 numeric(5, 1) NOT NULL,
  vida_util_pct_102 numeric(6, 1) NOT NULL,
  creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
  actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT pk_tbl_102_medicion PRIMARY KEY (idmedicion_102),
  CONSTRAINT chk_tbl_102_km CHECK (km_maquina_102 >= 0),
  CONSTRAINT chk_tbl_102_origen CHECK (origen_102 IN ('bluetooth', 'manual')),
  CONSTRAINT chk_tbl_102_cantidad_surcos CHECK (cantidad_surcos_102 IN (3, 4, 5)),
  CONSTRAINT chk_tbl_102_surco1_pos CHECK (surco1_102 IS NULL OR surco1_102 >= 0),
  CONSTRAINT chk_tbl_102_surco2_pos CHECK (surco2_102 IS NULL OR surco2_102 >= 0),
  CONSTRAINT chk_tbl_102_surco3_pos CHECK (surco3_102 IS NULL OR surco3_102 >= 0),
  CONSTRAINT chk_tbl_102_surco4_pos CHECK (surco4_102 IS NULL OR surco4_102 >= 0),
  CONSTRAINT chk_tbl_102_surco5_pos CHECK (surco5_102 IS NULL OR surco5_102 >= 0),
  CONSTRAINT chk_tbl_102_profundidad_estandar CHECK (profundidad_estandar_102 > 0 AND profundidad_estandar_102 <= 40),
  CONSTRAINT chk_tbl_102_vida_util_pct CHECK (vida_util_pct_102 >= 0),
  CONSTRAINT chk_tbl_102_surcos_segun_cantidad CHECK (
    (
      cantidad_surcos_102 = 3
      AND surco1_102 IS NOT NULL AND surco2_102 IS NOT NULL AND surco3_102 IS NOT NULL
      AND surco4_102 IS NULL AND surco5_102 IS NULL
    )
    OR (
      cantidad_surcos_102 = 4
      AND surco1_102 IS NOT NULL AND surco2_102 IS NOT NULL
      AND surco3_102 IS NOT NULL AND surco4_102 IS NOT NULL
      AND surco5_102 IS NULL
    )
    OR (
      cantidad_surcos_102 = 5
      AND surco1_102 IS NOT NULL AND surco2_102 IS NOT NULL AND surco3_102 IS NOT NULL
      AND surco4_102 IS NOT NULL AND surco5_102 IS NOT NULL
    )
  )
);

-- Si la tabla ya existia sin origen_102: ADD COLUMN ANTES de indexes/comments
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD COLUMN IF NOT EXISTS origen_102 varchar(20) DEFAULT 'bluetooth' NOT NULL;

ALTER TABLE public.tbl_102_medicion_profundidad
  DROP CONSTRAINT IF EXISTS chk_tbl_102_origen;
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT chk_tbl_102_origen
  CHECK (origen_102 IN ('bluetooth', 'manual'));

COMMENT ON TABLE public.tbl_102_medicion_profundidad IS
  'Medicion de profundidad (mm) por neumatico. Hasta 5 surcos; cantidad_surcos parametriza 3/4/5. Guarda eco Bluetooth ademas de los FK.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.idmaquina_102 IS
  'Maquina / bus (FK tbl_11_maquina).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.km_maquina_102 IS
  'Kilometraje de la maquina al momento de la lectura.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.idneumatico_102 IS
  'Neumatico resuelto (FK tbl_31). La app mapea cod_neumatico_leido_102 a id.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.cod_neumatico_leido_102 IS
  'Codigo tal como lo entrego el dispositivo Bluetooth (texto crudo).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.payload_bluetooth_102 IS
  'JSON crudo del dispositivo (auditoria / reproceso). No reemplaza columnas de negocio.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.idconductor_102 IS
  'Conductor (FK tbl_06_trabajador), mismo criterio que tbl_76.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.idtecnico_102 IS
  'Tecnico que toma la lectura (FK tbl_21_tecnico).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.origen_102 IS
  'Origen de la lectura: bluetooth (dispositivo) o manual (plan B teclado/planilla).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.cantidad_surcos_102 IS
  'Cuantos surcos aplican en esta lectura: 3, 4 o 5. Default 4.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.surco1_102 IS
  'Profundidad surco 1 (mm).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.surco2_102 IS
  'Profundidad surco 2 (mm).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.surco3_102 IS
  'Profundidad surco 3 (mm).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.surco4_102 IS
  'Profundidad surco 4 (mm). NULL si cantidad_surcos_102 = 3.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.surco5_102 IS
  'Profundidad surco 5 (mm). NULL si cantidad_surcos_102 IN (3, 4).';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.promedio_102 IS
  'Promedio solo de los surcos usados segun cantidad_surcos_102.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.profundidad_estandar_102 IS
  'Profundidad de nuevo (mm) del neumatico al momento de la lectura.';
COMMENT ON COLUMN public.tbl_102_medicion_profundidad.vida_util_pct_102 IS
  'Porcentaje de vida util grabado: promedio_102 / profundidad_estandar_102 * 100.';

CREATE INDEX IF NOT EXISTS idx_tbl_102_maquina
  ON public.tbl_102_medicion_profundidad (idmaquina_102);
CREATE INDEX IF NOT EXISTS idx_tbl_102_neumatico
  ON public.tbl_102_medicion_profundidad (idneumatico_102);
CREATE INDEX IF NOT EXISTS idx_tbl_102_conductor
  ON public.tbl_102_medicion_profundidad (idconductor_102);
CREATE INDEX IF NOT EXISTS idx_tbl_102_tecnico
  ON public.tbl_102_medicion_profundidad (idtecnico_102);
CREATE INDEX IF NOT EXISTS idx_tbl_102_fecha
  ON public.tbl_102_medicion_profundidad (fecha_102 DESC);
CREATE INDEX IF NOT EXISTS idx_tbl_102_maq_fecha
  ON public.tbl_102_medicion_profundidad (idmaquina_102, fecha_102 DESC);
CREATE INDEX IF NOT EXISTS idx_tbl_102_cod_leido
  ON public.tbl_102_medicion_profundidad (cod_neumatico_leido_102);
CREATE INDEX IF NOT EXISTS idx_tbl_102_origen
  ON public.tbl_102_medicion_profundidad (origen_102);

-- FKs (sin DO $$: DBeaver no corta mal el script)
ALTER TABLE public.tbl_102_medicion_profundidad DROP CONSTRAINT IF EXISTS fk_tbl_102_maquina;
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT fk_tbl_102_maquina
  FOREIGN KEY (idmaquina_102) REFERENCES public.tbl_11_maquina (idmaquina_11)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_102_medicion_profundidad DROP CONSTRAINT IF EXISTS fk_tbl_102_neumatico;
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT fk_tbl_102_neumatico
  FOREIGN KEY (idneumatico_102) REFERENCES public.tbl_31_neumatico (id_neumatico_31)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_102_medicion_profundidad DROP CONSTRAINT IF EXISTS fk_tbl_102_conductor;
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT fk_tbl_102_conductor
  FOREIGN KEY (idconductor_102) REFERENCES public.tbl_06_trabajador (idtrabajador_06)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_102_medicion_profundidad DROP CONSTRAINT IF EXISTS fk_tbl_102_tecnico;
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT fk_tbl_102_tecnico
  FOREIGN KEY (idtecnico_102) REFERENCES public.tbl_21_tecnico (id_tecnico_21)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_102_medicion_profundidad DROP CONSTRAINT IF EXISTS fk_tbl_102_posicion;
ALTER TABLE public.tbl_102_medicion_profundidad
  ADD CONSTRAINT fk_tbl_102_posicion
  FOREIGN KEY (idposicion_102) REFERENCES public.tbl_73_posicion_neumatico (idposicion_73)
  ON DELETE RESTRICT ON UPDATE CASCADE;
