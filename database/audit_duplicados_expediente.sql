-- Auditoría solo lectura: Bodega→Máquina duplicados el mismo día
-- y viajes abiertos en paralelo. Correr en DBeaver contra producción (Alt+X).

-- A) Instalaciones repetidas (misma fecha + máquina instalación + tipo)
WITH inst AS (
  SELECT
    e.idexpediente_86,
    e.folio_86,
    e.origen_alta_86,
    e.fecha_instalacion_86,
    e.valor_reparacion_86,
    e.cantidad_86,
    COALESCE(e.idmaquina_instalacion_86, e.idmaquina_86) AS id_maq_inst,
    rd.codigo_57 AS rep_cod,
    rd.nombre_57 AS rep_nom,
    mi.numinterno_11 AS maq_num,
    mi.ppu_11 AS maq_ppu
  FROM public.tbl_86_expediente_repuesto e
  JOIN public.tbl_57_repuesto_danado rd ON rd.idrepuestodanado_57 = e.idrepuestodanado_86
  LEFT JOIN public.tbl_11_maquina mi
    ON mi.idmaquina_11 = COALESCE(e.idmaquina_instalacion_86, e.idmaquina_86)
  WHERE e.estado_86 = 'BODEGA_A_MAQUINA'
    AND e.fecha_instalacion_86 IS NOT NULL
)
SELECT
  fecha_instalacion_86,
  maq_num,
  maq_ppu,
  rep_cod,
  rep_nom,
  COUNT(*) AS n,
  string_agg(folio_86, ', ' ORDER BY idexpediente_86) AS folios,
  string_agg(valor_reparacion_86::text, ', ' ORDER BY idexpediente_86) AS valores,
  MIN(idexpediente_86) AS id_canonico,
  string_agg(idexpediente_86::text, ', ' ORDER BY idexpediente_86) AS ids
FROM inst
GROUP BY fecha_instalacion_86, id_maq_inst, maq_num, maq_ppu, idrepuestodanado_86, rep_cod, rep_nom
HAVING COUNT(*) > 1
ORDER BY fecha_instalacion_86 DESC, n DESC;

-- B) Viajes abiertos en paralelo (misma máquina origen + tipo)
SELECT
  ma.numinterno_11 AS maq_num,
  ma.ppu_11 AS maq_ppu,
  rd.codigo_57 AS rep_cod,
  rd.nombre_57 AS rep_nom,
  COUNT(*) AS n,
  string_agg(e.folio_86 || ' (' || e.estado_86 || ')', ', ' ORDER BY e.idexpediente_86) AS folios
FROM public.tbl_86_expediente_repuesto e
JOIN public.tbl_11_maquina ma ON ma.idmaquina_11 = e.idmaquina_86
JOIN public.tbl_57_repuesto_danado rd ON rd.idrepuestodanado_57 = e.idrepuestodanado_86
WHERE e.estado_86 <> 'BODEGA_A_MAQUINA'
GROUP BY e.idmaquina_86, ma.numinterno_11, ma.ppu_11, e.idrepuestodanado_86, rd.codigo_57, rd.nombre_57
HAVING COUNT(*) > 1
ORDER BY n DESC;
