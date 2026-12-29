-- Lectura de presion por neumatico (Bluetooth / pistola / manual).
-- Convencion ERP: tbl_103_* / campos *_103.
-- Catalogo semaforo: tbl_101_presion_neumaticos.
-- En DBeaver: abrir el archivo, NO seleccionar texto, Alt+X (Execute SQL Script).
-- Idempotente.

CREATE TABLE IF NOT EXISTS public.tbl_103_medicion_presion (
  idmedicion_103 serial4 NOT NULL,
  idmaquina_103 int4 NOT NULL,
  km_maquina_103 numeric(12, 1) DEFAULT 0 NOT NULL,
  idneumatico_103 int4 NOT NULL,
  idposicion_103 int4 NULL,
  cod_neumatico_leido_103 varchar(40) NULL,
  payload_bluetooth_103 jsonb NULL,
  idconductor_103 int4 NOT NULL,
  idtecnico_103 int4 NOT NULL,
  fecha_103 date DEFAULT CURRENT_DATE NOT NULL,
  hora_103 time DEFAULT CURRENT_TIME NOT NULL,
  origen_103 varchar(20) DEFAULT 'bluetooth' NOT NULL,
  presion_103 numeric(6, 1) NOT NULL,
  presion_optima_103 numeric(6, 1) NOT NULL,
  creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
  actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT pk_tbl_103_medicion PRIMARY KEY (idmedicion_103),
  CONSTRAINT chk_tbl_103_km CHECK (km_maquina_103 >= 0),
  CONSTRAINT chk_tbl_103_origen CHECK (origen_103 IN ('bluetooth', 'manual')),
  CONSTRAINT chk_tbl_103_presion CHECK (presion_103 >= 0),
  CONSTRAINT chk_tbl_103_presion_optima CHECK (presion_optima_103 > 0 AND presion_optima_103 <= 200)
);

COMMENT ON TABLE public.tbl_103_medicion_presion IS
  'Medicion de presion (PSI) por neumatico. Dispositivo o manual; semaforo contra tbl_101.';
COMMENT ON COLUMN public.tbl_103_medicion_presion.idmaquina_103 IS
  'Maquina / bus (FK tbl_11_maquina).';
COMMENT ON COLUMN public.tbl_103_medicion_presion.km_maquina_103 IS
  'Kilometraje de la maquina al momento de la lectura.';
COMMENT ON COLUMN public.tbl_103_medicion_presion.idneumatico_103 IS
  'Neumatico resuelto (FK tbl_31). La app mapea cod_neumatico_leido_103 a id.';
COMMENT ON COLUMN public.tbl_103_medicion_presion.cod_neumatico_leido_103 IS
  'Codigo tal como lo entrego el dispositivo (texto crudo / eco).';
COMMENT ON COLUMN public.tbl_103_medicion_presion.payload_bluetooth_103 IS
  'JSON crudo del dispositivo (auditoria / reproceso).';
COMMENT ON COLUMN public.tbl_103_medicion_presion.idconductor_103 IS
  'Conductor (FK tbl_06_trabajador).';
COMMENT ON COLUMN public.tbl_103_medicion_presion.idtecnico_103 IS
  'Tecnico que toma la lectura (FK tbl_21_tecnico).';
COMMENT ON COLUMN public.tbl_103_medicion_presion.origen_103 IS
  'Origen: bluetooth (dispositivo) o manual (plan B).';
COMMENT ON COLUMN public.tbl_103_medicion_presion.presion_103 IS
  'Presion medida en PSI (fuente de verdad para el semaforo).';
COMMENT ON COLUMN public.tbl_103_medicion_presion.presion_optima_103 IS
  'Presion optima (PSI) del neumatico al momento de la lectura. No se recalcula si despues cambia el padron.';

CREATE INDEX IF NOT EXISTS idx_tbl_103_maquina
  ON public.tbl_103_medicion_presion (idmaquina_103);
CREATE INDEX IF NOT EXISTS idx_tbl_103_neumatico
  ON public.tbl_103_medicion_presion (idneumatico_103);
CREATE INDEX IF NOT EXISTS idx_tbl_103_conductor
  ON public.tbl_103_medicion_presion (idconductor_103);
CREATE INDEX IF NOT EXISTS idx_tbl_103_tecnico
  ON public.tbl_103_medicion_presion (idtecnico_103);
CREATE INDEX IF NOT EXISTS idx_tbl_103_fecha
  ON public.tbl_103_medicion_presion (fecha_103 DESC);
CREATE INDEX IF NOT EXISTS idx_tbl_103_maq_fecha
  ON public.tbl_103_medicion_presion (idmaquina_103, fecha_103 DESC);
CREATE INDEX IF NOT EXISTS idx_tbl_103_origen
  ON public.tbl_103_medicion_presion (origen_103);
CREATE INDEX IF NOT EXISTS idx_tbl_103_cod_leido
  ON public.tbl_103_medicion_presion (cod_neumatico_leido_103);

ALTER TABLE public.tbl_103_medicion_presion DROP CONSTRAINT IF EXISTS fk_tbl_103_maquina;
ALTER TABLE public.tbl_103_medicion_presion
  ADD CONSTRAINT fk_tbl_103_maquina
  FOREIGN KEY (idmaquina_103) REFERENCES public.tbl_11_maquina (idmaquina_11)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_103_medicion_presion DROP CONSTRAINT IF EXISTS fk_tbl_103_neumatico;
ALTER TABLE public.tbl_103_medicion_presion
  ADD CONSTRAINT fk_tbl_103_neumatico
  FOREIGN KEY (idneumatico_103) REFERENCES public.tbl_31_neumatico (id_neumatico_31)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_103_medicion_presion DROP CONSTRAINT IF EXISTS fk_tbl_103_conductor;
ALTER TABLE public.tbl_103_medicion_presion
  ADD CONSTRAINT fk_tbl_103_conductor
  FOREIGN KEY (idconductor_103) REFERENCES public.tbl_06_trabajador (idtrabajador_06)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_103_medicion_presion DROP CONSTRAINT IF EXISTS fk_tbl_103_tecnico;
ALTER TABLE public.tbl_103_medicion_presion
  ADD CONSTRAINT fk_tbl_103_tecnico
  FOREIGN KEY (idtecnico_103) REFERENCES public.tbl_21_tecnico (id_tecnico_21)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public.tbl_103_medicion_presion DROP CONSTRAINT IF EXISTS fk_tbl_103_posicion;
ALTER TABLE public.tbl_103_medicion_presion
  ADD CONSTRAINT fk_tbl_103_posicion
  FOREIGN KEY (idposicion_103) REFERENCES public.tbl_73_posicion_neumatico (idposicion_73)
  ON DELETE RESTRICT ON UPDATE CASCADE;
