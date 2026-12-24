-- Separa los reportes de neumaticos en dos permisos independientes.
-- MENU_NEUMATICOS_DURACION: menu Duracion neumaticos
-- MENU_NEUMATICOS_DANOS_CONDUCTOR: menu Danos por conductor
-- Quien ya tenia MENU_NEUMATICOS_REPORTES recibe los dos, para no perder acceso.
-- Despues se retira MENU_NEUMATICOS_REPORTES del catalogo.
-- En DBeaver: Alt+X. Ejecutar en la base de trabajo del ERP.

BEGIN;

INSERT INTO tbl_05_permiso (nombre_permiso_05, descripcion_05, orden_05)
SELECT v.nombre, v.descripcion, v.orden
FROM (VALUES
  ('MENU_NEUMATICOS_DURACION', 'Reporte de duracion de neumaticos', 4110),
  ('MENU_NEUMATICOS_DANOS_CONDUCTOR', 'Reporte de danos por conductor', 4115)
) AS v(nombre, descripcion, orden)
WHERE NOT EXISTS (
  SELECT 1 FROM tbl_05_permiso p WHERE p.nombre_permiso_05 = v.nombre
);

UPDATE tbl_05_permiso p
SET descripcion_05 = v.descripcion, orden_05 = v.orden
FROM (VALUES
  ('MENU_NEUMATICOS_DURACION', 'Reporte de duracion de neumaticos', 4110),
  ('MENU_NEUMATICOS_DANOS_CONDUCTOR', 'Reporte de danos por conductor', 4115)
) AS v(nombre, descripcion, orden)
WHERE p.nombre_permiso_05 = v.nombre;

INSERT INTO tbl_050_nivel_permiso (id_nivel_04, id_permiso_05)
SELECT DISTINCT np.id_nivel_04, p.id_permiso_05
FROM tbl_050_nivel_permiso np
JOIN tbl_05_permiso po ON po.id_permiso_05 = np.id_permiso_05
CROSS JOIN tbl_05_permiso p
WHERE po.nombre_permiso_05 = 'MENU_NEUMATICOS_REPORTES'
  AND p.nombre_permiso_05 IN ('MENU_NEUMATICOS_DURACION', 'MENU_NEUMATICOS_DANOS_CONDUCTOR')
  AND NOT EXISTS (
    SELECT 1 FROM tbl_050_nivel_permiso x
    WHERE x.id_nivel_04 = np.id_nivel_04
      AND x.id_permiso_05 = p.id_permiso_05
  );

INSERT INTO tbl_000_usuario_permiso (id_usuario_000, id_permiso_000)
SELECT DISTINCT up.id_usuario_000, p.id_permiso_05
FROM tbl_000_usuario_permiso up
JOIN tbl_05_permiso po ON po.id_permiso_05 = up.id_permiso_000
CROSS JOIN tbl_05_permiso p
WHERE po.nombre_permiso_05 = 'MENU_NEUMATICOS_REPORTES'
  AND p.nombre_permiso_05 IN ('MENU_NEUMATICOS_DURACION', 'MENU_NEUMATICOS_DANOS_CONDUCTOR')
  AND NOT EXISTS (
    SELECT 1 FROM tbl_000_usuario_permiso x
    WHERE x.id_usuario_000 = up.id_usuario_000
      AND x.id_permiso_000 = p.id_permiso_05
  );

DELETE FROM tbl_050_nivel_permiso np
USING tbl_05_permiso p
WHERE np.id_permiso_05 = p.id_permiso_05
  AND p.nombre_permiso_05 = 'MENU_NEUMATICOS_REPORTES';

DELETE FROM tbl_000_usuario_permiso up
USING tbl_05_permiso p
WHERE up.id_permiso_000 = p.id_permiso_05
  AND p.nombre_permiso_05 = 'MENU_NEUMATICOS_REPORTES';

DELETE FROM tbl_05_permiso
WHERE nombre_permiso_05 = 'MENU_NEUMATICOS_REPORTES';

COMMIT;

SELECT id_permiso_05, nombre_permiso_05, descripcion_05, orden_05
FROM tbl_05_permiso
WHERE nombre_permiso_05 IN (
  'MENU_NEUMATICOS_DURACION',
  'MENU_NEUMATICOS_DANOS_CONDUCTOR',
  'MENU_NEUMATICOS_REPORTES'
)
ORDER BY orden_05, nombre_permiso_05;
