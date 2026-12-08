-- =============================================================================
-- Asignación productos de aseo por centro de costo (tbl_23)
-- Cabecera: tbl_104_prod_aseo_ccosto_main
-- Detalle:  tbl_105_prod_aseo_ccosto_detail
-- Reutiliza catálogo tbl_10_productoaseo. NO modifica tbl_11 / tbl_12 / tbl_13.
-- En DBeaver: Alt+X (Execute SQL Script). Idempotente.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.tbl_104_prod_aseo_ccosto_main (
  id_prod_aseo_ccosto_main_104 serial4 NOT NULL,
  id_prod_aseo_ccosto_104 int4 NOT NULL,
  idtrabajador_104 int4 NOT NULL,
  idresponsableentrega_104 int4 NOT NULL,
  fecha_104 date DEFAULT CURRENT_DATE NOT NULL,
  hora_104 time DEFAULT CURRENT_TIME NOT NULL,
  CONSTRAINT pk_tbl_104_prod_aseo_ccosto_main PRIMARY KEY (id_prod_aseo_ccosto_main_104)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tbl_104_asig_unica
  ON public.tbl_104_prod_aseo_ccosto_main (
    id_prod_aseo_ccosto_104,
    idtrabajador_104,
    fecha_104,
    hora_104,
    idresponsableentrega_104
  );

CREATE INDEX IF NOT EXISTS idx_tbl_104_ccosto ON public.tbl_104_prod_aseo_ccosto_main (id_prod_aseo_ccosto_104);
CREATE INDEX IF NOT EXISTS idx_tbl_104_trabajador ON public.tbl_104_prod_aseo_ccosto_main (idtrabajador_104);
CREATE INDEX IF NOT EXISTS idx_tbl_104_fecha ON public.tbl_104_prod_aseo_ccosto_main (fecha_104 DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_104_ccosto') THEN
    ALTER TABLE public.tbl_104_prod_aseo_ccosto_main
      ADD CONSTRAINT fk_tbl_104_ccosto
      FOREIGN KEY (id_prod_aseo_ccosto_104)
      REFERENCES public.tbl_23_prod_aseo_ccosto (id_prod_aseo_ccosto_23)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_104_trabajador') THEN
    ALTER TABLE public.tbl_104_prod_aseo_ccosto_main
      ADD CONSTRAINT fk_tbl_104_trabajador
      FOREIGN KEY (idtrabajador_104)
      REFERENCES public.tbl_06_trabajador (idtrabajador_06)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_104_responsable') THEN
    ALTER TABLE public.tbl_104_prod_aseo_ccosto_main
      ADD CONSTRAINT fk_tbl_104_responsable
      FOREIGN KEY (idresponsableentrega_104)
      REFERENCES public.tbl_08_responsable_entrega (idresponsableentrega_08)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.tbl_105_prod_aseo_ccosto_detail (
  id_prod_aseo_ccosto_detail_105 serial4 NOT NULL,
  id_prod_aseo_ccosto_main_105 int4 NOT NULL,
  idproductoaseo_105 int4 NOT NULL,
  cantidad_105 numeric(12, 2) NOT NULL,
  CONSTRAINT pk_tbl_105_prod_aseo_ccosto_detail PRIMARY KEY (id_prod_aseo_ccosto_detail_105),
  CONSTRAINT chk_tbl_105_cantidad_pos CHECK (cantidad_105 > 0)
);

CREATE INDEX IF NOT EXISTS idx_tbl_105_main ON public.tbl_105_prod_aseo_ccosto_detail (id_prod_aseo_ccosto_main_105);
CREATE INDEX IF NOT EXISTS idx_tbl_105_producto ON public.tbl_105_prod_aseo_ccosto_detail (idproductoaseo_105);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_105_main') THEN
    ALTER TABLE public.tbl_105_prod_aseo_ccosto_detail
      ADD CONSTRAINT fk_tbl_105_main
      FOREIGN KEY (id_prod_aseo_ccosto_main_105)
      REFERENCES public.tbl_104_prod_aseo_ccosto_main (id_prod_aseo_ccosto_main_104)
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_105_producto') THEN
    ALTER TABLE public.tbl_105_prod_aseo_ccosto_detail
      ADD CONSTRAINT fk_tbl_105_producto
      FOREIGN KEY (idproductoaseo_105)
      REFERENCES public.tbl_10_productoaseo (idproductoaseo_10)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMENT ON TABLE public.tbl_104_prod_aseo_ccosto_main IS
  'Cabecera asignación productos aseo por centro de costo (tbl_23).';
COMMENT ON TABLE public.tbl_105_prod_aseo_ccosto_detail IS
  'Detalle de productos (tbl_10) de una asignación por ccosto.';
