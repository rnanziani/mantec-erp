-- =============================================================================
-- Catálogos de generación de máquina y tipo de embrague + FK en tbl_11_maquina
-- Idempotente: se puede ejecutar más de una vez.
--
-- Agregar un valor nuevo en el futuro (sin tocar el esquema):
--   INSERT INTO public.tbl_106_generacion_maquina (codigo_106, nombre_106, orden_106)
--   VALUES ('CUARTA', 'Cuarta', 4);
--   INSERT INTO public.tbl_107_tipo_embrague (codigo_107, nombre_107, orden_107)
--   VALUES ('EXTRA_REFORZADO', 'Extra reforzado', 3);
-- Dar de baja (no se borra; las máquinas que lo usan lo conservan):
--   UPDATE public.tbl_106_generacion_maquina SET activo_106 = false WHERE codigo_106 = 'PRIMERA';
-- =============================================================================

BEGIN;

-- 1) Catálogo: generación de máquina -----------------------------------------
CREATE TABLE IF NOT EXISTS public.tbl_106_generacion_maquina (
    idgeneracion_106 serial4 NOT NULL,
    codigo_106 varchar(30) NOT NULL,
    nombre_106 varchar(60) NOT NULL,
    orden_106 int2 DEFAULT 0 NOT NULL,
    activo_106 bool DEFAULT true NOT NULL,
    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT pk_tbl_106_generacion PRIMARY KEY (idgeneracion_106),
    CONSTRAINT uk_tbl_106_codigo UNIQUE (codigo_106),
    CONSTRAINT chk_tbl_106_codigo_no_vacio CHECK (TRIM(BOTH FROM codigo_106) <> ''),
    CONSTRAINT chk_tbl_106_nombre_no_vacio CHECK (TRIM(BOTH FROM nombre_106) <> '')
);

COMMENT ON TABLE public.tbl_106_generacion_maquina IS 'Catálogo de generaciones de máquina (Primera, Segunda, Tercera…)';

INSERT INTO public.tbl_106_generacion_maquina (codigo_106, nombre_106, orden_106) VALUES
    ('PRIMERA', 'Primera', 1),
    ('SEGUNDA', 'Segunda', 2),
    ('TERCERA', 'Tercera', 3)
ON CONFLICT (codigo_106) DO NOTHING;

-- 2) Catálogo: tipo de embrague ----------------------------------------------
CREATE TABLE IF NOT EXISTS public.tbl_107_tipo_embrague (
    idtipo_embrague_107 serial4 NOT NULL,
    codigo_107 varchar(30) NOT NULL,
    nombre_107 varchar(60) NOT NULL,
    orden_107 int2 DEFAULT 0 NOT NULL,
    activo_107 bool DEFAULT true NOT NULL,
    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT pk_tbl_107_tipo_embrague PRIMARY KEY (idtipo_embrague_107),
    CONSTRAINT uk_tbl_107_codigo UNIQUE (codigo_107),
    CONSTRAINT chk_tbl_107_codigo_no_vacio CHECK (TRIM(BOTH FROM codigo_107) <> ''),
    CONSTRAINT chk_tbl_107_nombre_no_vacio CHECK (TRIM(BOTH FROM nombre_107) <> '')
);

COMMENT ON TABLE public.tbl_107_tipo_embrague IS 'Catálogo de tipos de embrague (Normal, Reforzado…)';

INSERT INTO public.tbl_107_tipo_embrague (codigo_107, nombre_107, orden_107) VALUES
    ('NORMAL', 'Normal', 1),
    ('REFORZADO', 'Reforzado', 2)
ON CONFLICT (codigo_107) DO NOTHING;

-- 3) Columnas en tbl_11_maquina (opcionales: hoy ninguna máquina tiene el dato) -
ALTER TABLE public.tbl_11_maquina
    ADD COLUMN IF NOT EXISTS idgeneracion_11 int4 NULL,
    ADD COLUMN IF NOT EXISTS idtipo_embrague_11 int4 NULL;

COMMENT ON COLUMN public.tbl_11_maquina.idgeneracion_11 IS 'FK a tbl_106_generacion_maquina';
COMMENT ON COLUMN public.tbl_11_maquina.idtipo_embrague_11 IS 'FK a tbl_107_tipo_embrague';

-- 4) Claves foráneas (RESTRICT: no se puede borrar un valor en uso; se desactiva) -
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_11_generacion') THEN
        ALTER TABLE public.tbl_11_maquina
            ADD CONSTRAINT fk_tbl_11_generacion
            FOREIGN KEY (idgeneracion_11)
            REFERENCES public.tbl_106_generacion_maquina (idgeneracion_106)
            ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tbl_11_tipo_embrague') THEN
        ALTER TABLE public.tbl_11_maquina
            ADD CONSTRAINT fk_tbl_11_tipo_embrague
            FOREIGN KEY (idtipo_embrague_11)
            REFERENCES public.tbl_107_tipo_embrague (idtipo_embrague_107)
            ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tbl_11_generacion ON public.tbl_11_maquina (idgeneracion_11);
CREATE INDEX IF NOT EXISTS idx_tbl_11_tipo_embrague ON public.tbl_11_maquina (idtipo_embrague_11);

COMMIT;

-- Verificación
SELECT 'generacion' AS catalogo, codigo_106 AS codigo, nombre_106 AS nombre, activo_106 AS activo
FROM public.tbl_106_generacion_maquina
UNION ALL
SELECT 'embrague', codigo_107, nombre_107, activo_107
FROM public.tbl_107_tipo_embrague
ORDER BY 1, 2;
