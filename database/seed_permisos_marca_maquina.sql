-- Menú Marcas de máquina, junto al catálogo de repuestos dañados.
-- En DBeaver, sobre la base del ERP: Alt+X. Se puede ejecutar más de una vez.
-- Quien ya mantiene el catálogo de repuestos recibe este permiso una vez.

INSERT INTO tbl_05_permiso (nombre_permiso_05, descripcion_05, orden_05)
SELECT v.nombre, v.descripcion, v.orden
FROM (VALUES
  ('MENU_REPUESTOS_DANADOS_MARCA_MAQUINA', 'Catálogo de marcas de máquina', 2485)
) AS v(nombre, descripcion, orden)
WHERE NOT EXISTS (
  SELECT 1 FROM tbl_05_permiso p WHERE p.nombre_permiso_05 = v.nombre
);

UPDATE tbl_05_permiso p
SET descripcion_05 = v.descripcion, orden_05 = v.orden
FROM (VALUES
  ('MENU_REPUESTOS_DANADOS_MARCA_MAQUINA', 'Catálogo de marcas de máquina', 2485)
) AS v(nombre, descripcion, orden)
WHERE p.nombre_permiso_05 = v.nombre;

INSERT INTO tbl_050_nivel_permiso (id_nivel_04, id_permiso_05)
SELECT 1, p.id_permiso_05
FROM tbl_05_permiso p
WHERE p.nombre_permiso_05 = 'MENU_REPUESTOS_DANADOS_MARCA_MAQUINA'
  AND NOT EXISTS (
    SELECT 1 FROM tbl_050_nivel_permiso np
    WHERE np.id_nivel_04 = 1
      AND np.id_permiso_05 = p.id_permiso_05
  );

INSERT INTO tbl_000_usuario_permiso (id_usuario_000, id_permiso_000)
SELECT u.id_usuario_00, p.id_permiso_05
FROM tbl_00_usuario u
CROSS JOIN tbl_05_permiso p
WHERE u.username ILIKE 'admin%'
  AND p.nombre_permiso_05 = 'MENU_REPUESTOS_DANADOS_MARCA_MAQUINA'
  AND NOT EXISTS (
    SELECT 1 FROM tbl_000_usuario_permiso x
    WHERE x.id_usuario_000 = u.id_usuario_00
      AND x.id_permiso_000 = p.id_permiso_05
  );

INSERT INTO tbl_050_nivel_permiso (id_nivel_04, id_permiso_05)
SELECT DISTINCT np.id_nivel_04, p.id_permiso_05
FROM tbl_050_nivel_permiso np
JOIN tbl_05_permiso po ON po.id_permiso_05 = np.id_permiso_05
CROSS JOIN tbl_05_permiso p
WHERE po.nombre_permiso_05 = 'MENU_REPUESTOS_DANADOS_CATALOGO'
  AND p.nombre_permiso_05 = 'MENU_REPUESTOS_DANADOS_MARCA_MAQUINA'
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
WHERE po.nombre_permiso_05 = 'MENU_REPUESTOS_DANADOS_CATALOGO'
  AND p.nombre_permiso_05 = 'MENU_REPUESTOS_DANADOS_MARCA_MAQUINA'
  AND NOT EXISTS (
    SELECT 1 FROM tbl_000_usuario_permiso x
    WHERE x.id_usuario_000 = up.id_usuario_000
      AND x.id_permiso_000 = p.id_permiso_05
  );

SELECT id_permiso_05, nombre_permiso_05, descripcion_05, orden_05
FROM tbl_05_permiso
WHERE nombre_permiso_05 = 'MENU_REPUESTOS_DANADOS_MARCA_MAQUINA';
