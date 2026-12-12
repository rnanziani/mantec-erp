-- Posición 9: neumático de repuesto que lleva cada bus.
-- El plano de ejes sigue siendo 1-8. No entra al tren delantero (1-2).
-- En DBeaver: Alt+X. Idempotente.

INSERT INTO public.tbl_73_posicion_neumatico (codigo_73, descripcion_73, numero_73, orden_73, activo_73)
SELECT 'P9', 'REPUESTO', 9, 9, true
WHERE EXISTS (
  SELECT 1 FROM public.tbl_73_posicion_neumatico WHERE UPPER(codigo_73) = 'P8'
)
AND NOT EXISTS (
  SELECT 1 FROM public.tbl_73_posicion_neumatico
  WHERE UPPER(codigo_73) = 'P9' OR numero_73 = 9
);

UPDATE public.tbl_73_posicion_neumatico
SET descripcion_73 = 'REPUESTO',
    numero_73 = 9,
    orden_73 = 9,
    activo_73 = true,
    actualizado_en = CURRENT_TIMESTAMP
WHERE UPPER(codigo_73) = 'P9'
  AND (numero_73 IS NULL OR numero_73 = 9);

SELECT idposicion_73, codigo_73, descripcion_73, numero_73, activo_73
FROM public.tbl_73_posicion_neumatico
WHERE activo_73 = true
ORDER BY COALESCE(numero_73, orden_73), codigo_73;
