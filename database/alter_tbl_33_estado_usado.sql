-- El ciclo del neumático queda en tres estados: NUEVO, USADO y BAJA.
-- MONTADO pasa a llamarse USADO (el mismo id, para no reescribir cada cubierta).
-- EN_BODEGA deja de usarse: si alguna cubierta lo tenía, queda en USADO.
-- En DBeaver: abrir el archivo, NO seleccionar texto, Alt+X.
-- Idempotente.

UPDATE public.tbl_33_estado_neumatico
SET estado_33 = 'USADO',
    descripcion_33 = 'Usado: ya se montó en una máquina',
    orden_33 = 20,
    activo_33 = true
WHERE UPPER(TRIM(estado_33)) = 'MONTADO'
  AND NOT EXISTS (
    SELECT 1
    FROM public.tbl_33_estado_neumatico
    WHERE UPPER(TRIM(estado_33)) = 'USADO'
  );

UPDATE public.tbl_31_neumatico n
SET id_estado_31 = usado.id_estado_33
FROM public.tbl_33_estado_neumatico usado
WHERE UPPER(TRIM(usado.estado_33)) = 'USADO'
  AND n.id_estado_31 IN (
    SELECT e.id_estado_33
    FROM public.tbl_33_estado_neumatico e
    WHERE UPPER(TRIM(e.estado_33)) IN ('MONTADO', 'EN_BODEGA')
  );

UPDATE public.tbl_33_estado_neumatico
SET activo_33 = false,
    descripcion_33 = 'Reemplazado por USADO'
WHERE UPPER(TRIM(estado_33)) IN ('MONTADO', 'EN_BODEGA');

SELECT estado_33, descripcion_33, activo_33, orden_33,
       (SELECT COUNT(*) FROM public.tbl_31_neumatico n WHERE n.id_estado_31 = e.id_estado_33) AS cubiertas
FROM public.tbl_33_estado_neumatico e
ORDER BY orden_33, id_estado_33;
