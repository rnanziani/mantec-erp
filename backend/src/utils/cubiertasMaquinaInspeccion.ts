import { pool } from '../db.js';
import { esTrenDelantero } from './trenNeumatico.js';

export type CubiertaSlot = {
  idposicion_73: number;
  codigo_73: string;
  descripcion_73: string;
  numero_73: number | null;
  ocupada: boolean;
  idneumatico_31: number | null;
  cod_neumatico_31: string | null;
  marca_32: string | null;
  modelo_31: string | null;
  medida_31: string | null;
  estado_33: string | null;
};

export type MaquinaInspeccionable = {
  idmaquina_11: number;
  numinterno_11: string | null;
  ppu_11: string | null;
  cubiertas_delanteras: number;
};

export type KmAnteriorMaquina = {
  km: number;
  fecha: string | null;
  hora: string | null;
  fuente: 'acta' | 'profundidad' | 'presion';
};

const CTE_ULTIMO_EVENTO = `
WITH ev AS (
  SELECT d.idneumatico_77 AS idneu,
         d.idposicion_77 AS idpos,
         m.idmaquina_76 AS idmaq,
         (m.fecha_76 + COALESCE(m.hora_76, time '00:00')) AS ts,
         m.idtrazabilidad_76 AS idacta,
         1 AS tipo
    FROM tbl_77_d_montaje_neumatico d
    JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_77
  UNION ALL
  SELECT d.idneumatico_78,
         d.idposicion_destino_78,
         m.idmaquina_76,
         (m.fecha_76 + COALESCE(m.hora_76, time '00:00')),
         m.idtrazabilidad_76,
         2
    FROM tbl_78_d_rotacion_neumatico d
    JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_78
  UNION ALL
  SELECT d.idneumatico_80,
         NULL::int4,
         m.idmaquina_76,
         (m.fecha_76 + COALESCE(m.hora_76, time '00:00')),
         m.idtrazabilidad_76,
         3
    FROM tbl_80_d_baja_neumatico d
    JOIN tbl_76_m_trazabilidad_neumatico m ON m.idtrazabilidad_76 = d.idtrazabilidad_80
),
ult AS (
  SELECT DISTINCT ON (idneu) idneu, idpos, idmaq, tipo
    FROM ev
   ORDER BY idneu, ts DESC, idacta DESC, tipo DESC
)
`;

/** Neumáticos montados hoy en una máquina (último evento ≠ baja), con posición. */
async function montadosEnMaquina(idMaquina: number) {
  const result = await pool.query<{
    idneu: number;
    idpos: number;
    cod_neumatico_31: string;
    marca_32: string | null;
    modelo_31: string | null;
    medida_31: string | null;
    estado_33: string | null;
    codigo_73: string;
    descripcion_73: string;
    numero_73: number | null;
    idposicion_73: number;
  }>(
    `${CTE_ULTIMO_EVENTO}
     SELECT ult.idneu,
            ult.idpos,
            n.cod_neumatico_31,
            mk.marca_32,
            n.modelo_31,
            n.medida_31,
            e.estado_33,
            p.codigo_73,
            p.descripcion_73,
            p.numero_73,
            p.idposicion_73
       FROM ult
       JOIN tbl_31_neumatico n ON n.id_neumatico_31 = ult.idneu
       JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = ult.idpos
       LEFT JOIN tbl_32_marca_neumatico mk ON mk.id_marca_32 = n.id_marca_31
       LEFT JOIN tbl_33_estado_neumatico e ON e.id_estado_33 = n.id_estado_31
      WHERE ult.idmaq = $1
        AND ult.tipo <> 3
        AND ult.idpos IS NOT NULL
        AND UPPER(BTRIM(COALESCE(n.cod_neumatico_31, ''))) NOT LIKE 'TSN%'
      ORDER BY COALESCE(p.numero_73, p.orden_73), p.codigo_73`,
    [idMaquina]
  );
  return result.rows;
}

/**
 * Último odómetro conocido de la máquina: el más reciente entre
 * actas de trazabilidad (76) e inspecciones (102/103).
 * Referencia en pantalla (piso); el km nuevo no debe ser menor.
 */
export async function ultimoKmMaquina(idMaquina: number): Promise<KmAnteriorMaquina | null> {
  const result = await pool.query<{
    km: string | number;
    fecha: string | Date | null;
    hora: string | null;
    fuente: 'acta' | 'profundidad' | 'presion';
  }>(
    `SELECT km, fecha, hora, fuente
       FROM (
         SELECT km_maquina_76 AS km,
                fecha_76 AS fecha,
                hora_76::text AS hora,
                'acta'::text AS fuente,
                (fecha_76 + COALESCE(hora_76, time '00:00')) AS ts
           FROM tbl_76_m_trazabilidad_neumatico
          WHERE idmaquina_76 = $1
         UNION ALL
         SELECT km_maquina_102,
                fecha_102,
                hora_102::text,
                'profundidad',
                (fecha_102 + COALESCE(hora_102, time '00:00'))
           FROM tbl_102_medicion_profundidad
          WHERE idmaquina_102 = $1
         UNION ALL
         SELECT km_maquina_103,
                fecha_103,
                hora_103::text,
                'presion',
                (fecha_103 + COALESCE(hora_103, time '00:00'))
           FROM tbl_103_medicion_presion
          WHERE idmaquina_103 = $1
       ) u
      ORDER BY ts DESC NULLS LAST
      LIMIT 1`,
    [idMaquina]
  );

  const row = result.rows[0];
  if (!row) return null;
  const km = Number(row.km);
  if (!Number.isFinite(km) || km < 0) return null;

  let fecha: string | null = null;
  if (row.fecha != null) {
    if (row.fecha instanceof Date) fecha = row.fecha.toISOString().slice(0, 10);
    else fecha = String(row.fecha).slice(0, 10);
  }

  return {
    km,
    fecha,
    hora: row.hora ? String(row.hora).slice(0, 8) : null,
    fuente: row.fuente,
  };
}

/** Slots del tren delantero (+ ocupación) para una máquina. Fase 1: solo eje 1. */
export async function cubiertasDelanterasMaquina(idMaquina: number): Promise<CubiertaSlot[]> {
  const pos = await pool.query<{
    idposicion_73: number;
    codigo_73: string;
    descripcion_73: string;
    numero_73: number | null;
    orden_73: number | null;
  }>(
    `SELECT idposicion_73, codigo_73, descripcion_73, numero_73, orden_73
       FROM tbl_73_posicion_neumatico
      WHERE activo_73 = true
      ORDER BY COALESCE(numero_73, orden_73), codigo_73`
  );

  // P1/P2 (acta), L1/R1 (plano) o numero_73 1..2
  const delanteras = pos.rows.filter((p) => esTrenDelantero(p.codigo_73, p.numero_73));
  const montados = await montadosEnMaquina(idMaquina);
  const byPos = new Map(montados.map((m) => [Number(m.idposicion_73), m]));

  return delanteras.map((p) => {
    const m = byPos.get(Number(p.idposicion_73));
    if (!m) {
      return {
        idposicion_73: p.idposicion_73,
        codigo_73: p.codigo_73,
        descripcion_73: p.descripcion_73,
        numero_73: p.numero_73,
        ocupada: false,
        idneumatico_31: null,
        cod_neumatico_31: null,
        marca_32: null,
        modelo_31: null,
        medida_31: null,
        estado_33: null,
      };
    }
    return {
      idposicion_73: p.idposicion_73,
      codigo_73: p.codigo_73,
      descripcion_73: p.descripcion_73,
      numero_73: p.numero_73,
      ocupada: true,
      idneumatico_31: Number(m.idneu),
      cod_neumatico_31: m.cod_neumatico_31,
      marca_32: m.marca_32,
      modelo_31: m.modelo_31,
      medida_31: m.medida_31,
      estado_33: m.estado_33,
    };
  });
}

/** Máquinas con al menos una cubierta de fuego en tren delantero. */
export async function listMaquinasInspeccionables(): Promise<MaquinaInspeccionable[]> {
  const result = await pool.query<{
    idmaq: number;
    idpos: number;
    codigo_73: string;
    numero_73: number | null;
    numinterno_11: string | null;
    ppu_11: string | null;
  }>(
    `${CTE_ULTIMO_EVENTO}
     SELECT ult.idmaq,
            ult.idpos,
            p.codigo_73,
            p.numero_73,
            mq.numinterno_11,
            mq.ppu_11
       FROM ult
       JOIN tbl_31_neumatico n ON n.id_neumatico_31 = ult.idneu
       JOIN tbl_73_posicion_neumatico p ON p.idposicion_73 = ult.idpos
       JOIN tbl_11_maquina mq ON mq.idmaquina_11 = ult.idmaq
      WHERE ult.tipo <> 3
        AND ult.idpos IS NOT NULL
        AND UPPER(BTRIM(COALESCE(n.cod_neumatico_31, ''))) NOT LIKE 'TSN%'`
  );

  const map = new Map<number, MaquinaInspeccionable>();
  for (const row of result.rows) {
    if (!esTrenDelantero(row.codigo_73, row.numero_73)) continue;
    const id = Number(row.idmaq);
    const prev = map.get(id);
    if (prev) {
      prev.cubiertas_delanteras += 1;
    } else {
      map.set(id, {
        idmaquina_11: id,
        numinterno_11: row.numinterno_11,
        ppu_11: row.ppu_11,
        cubiertas_delanteras: 1,
      });
    }
  }

  return [...map.values()].sort((a, b) =>
    String(a.ppu_11 || a.numinterno_11 || '').localeCompare(String(b.ppu_11 || b.numinterno_11 || ''), 'es')
  );
}
