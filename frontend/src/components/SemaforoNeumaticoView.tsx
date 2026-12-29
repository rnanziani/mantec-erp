import React, { useEffect, useState } from 'react';
import { showSuccess, showError } from '../utils/swal';
import './BodegaView.css';
import { apiUrl } from '../lib/apiClient';

type ModoSemaforo = 'profundidad' | 'presion';

interface FilaSemaforo {
  id: number;
  color: string;
  limMin: string;
  limMax: string;
  estado: string;
}

const CONFIG = {
  profundidad: {
    titulo: 'Profundidad neumáticos',
    unidad: 'mm',
    api: '/profundidad-neumaticos',
    nota: 'Semáforo en mm para el neumático de referencia (máximo del verde). Cada cubierta se clasifica con su profundidad de nuevo. El rojo no baja del máximo de retiro. Solo se editan los límites.',
  },
  presion: {
    titulo: 'Presión neumáticos',
    unidad: 'PSI',
    api: '/presion-neumaticos',
    nota: 'Semáforo en PSI para la presión de referencia (máximo del verde). Cada cubierta se clasifica con su presión óptima. Solo Bueno / Malo. Solo se editan los límites.',
  },
} as const;

function colorBadgeClass(color: string): string {
  const c = color.trim().toLowerCase();
  if (c === 'verde') return 'badge badge-success';
  if (c === 'amarillo') return 'badge badge-warning';
  if (c === 'rojo') return 'badge badge-danger';
  return 'badge';
}

function mapRow(modo: ModoSemaforo, raw: Record<string, unknown>): FilaSemaforo {
  if (modo === 'profundidad') {
    return {
      id: Number(raw.id_profundidad_100),
      color: String(raw.color_100 ?? ''),
      limMin: String(raw.lim_min_100 ?? ''),
      limMax: String(raw.lim_max_100 ?? ''),
      estado: String(raw.estado_100 ?? ''),
    };
  }
  return {
    id: Number(raw.id_presion_101),
    color: String(raw.color_101 ?? ''),
    limMin: String(raw.lim_min_101 ?? ''),
    limMax: String(raw.lim_max_101 ?? ''),
    estado: String(raw.estado_101 ?? ''),
  };
}

interface Props {
  modo: ModoSemaforo;
}

const SemaforoNeumaticoView: React.FC<Props> = ({ modo }) => {
  const cfg = CONFIG[modo];
  const [filas, setFilas] = useState<FilaSemaforo[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editMin, setEditMin] = useState('');
  const [editMax, setEditMax] = useState('');

  const API_URL = apiUrl(cfg.api);

  const fetchFilas = async () => {
    setLoading(true);
    try {
      const res = await fetch(API_URL);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setFilas(data.data.map((r: Record<string, unknown>) => mapRow(modo, r)));
      } else {
        await showError('Error', data.error || 'Error al cargar el catálogo');
      }
    } catch (err) {
      console.error(err);
      await showError('Error', 'Error al cargar el catálogo');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFilas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo]);

  const startEdit = (f: FilaSemaforo) => {
    setEditingId(f.id);
    setEditMin(f.limMin);
    setEditMax(f.limMax);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditMin('');
    setEditMax('');
  };

  const saveEdit = async (id: number) => {
    const min = Number(editMin);
    const max = Number(editMax);
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      await showError('Validación', 'Los límites deben ser numéricos');
      return;
    }
    if (min < 0) {
      await showError('Validación', 'El límite mínimo no puede ser negativo');
      return;
    }
    if (max < min) {
      await showError('Validación', 'El límite máximo debe ser ≥ al mínimo');
      return;
    }

    const body =
      modo === 'profundidad'
        ? { lim_min_100: min, lim_max_100: max }
        : { lim_min_101: min, lim_max_101: max };

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        await showSuccess('¡Guardado!', data.message || 'Límites actualizados');
        cancelEdit();
        await fetchFilas();
      } else {
        await showError('Error', data.error || 'No se pudo actualizar');
      }
    } catch (err) {
      console.error(err);
      await showError('Error', 'Error al guardar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bodega-view">
      <div className="view-header">
        <div>
          <h2>{cfg.titulo}</h2>
          <p className="semaforo-note">{cfg.nota}</p>
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Color</th>
              <th>Estado</th>
              <th>Lím. mín. ({cfg.unidad})</th>
              <th>Lím. máx. ({cfg.unidad})</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading && filas.length === 0 ? (
              <tr>
                <td colSpan={6}>Cargando...</td>
              </tr>
            ) : filas.length === 0 ? (
              <tr>
                <td colSpan={6}>No hay rangos cargados en el catálogo</td>
              </tr>
            ) : (
              filas.map((f) => {
                const editing = editingId === f.id;
                return (
                  <tr key={f.id}>
                    <td>{f.id}</td>
                    <td>
                      <span className={colorBadgeClass(f.color)}>{f.color}</span>
                    </td>
                    <td>{f.estado}</td>
                    <td>
                      {editing ? (
                        <input
                          className="form-input"
                          type="number"
                          step="0.1"
                          min={0}
                          value={editMin}
                          onChange={(e) => setEditMin(e.target.value)}
                          aria-label={`Límite mínimo ${f.color}`}
                        />
                      ) : (
                        f.limMin
                      )}
                    </td>
                    <td>
                      {editing ? (
                        <input
                          className="form-input"
                          type="number"
                          step="0.1"
                          min={0}
                          value={editMax}
                          onChange={(e) => setEditMax(e.target.value)}
                          aria-label={`Límite máximo ${f.color}`}
                        />
                      ) : (
                        f.limMax
                      )}
                    </td>
                    <td className="actions">
                      {editing ? (
                        <>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => saveEdit(f.id)}
                            disabled={loading}
                            aria-label={`Guardar ${f.color}`}
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={cancelEdit}
                            disabled={loading}
                            aria-label="Cancelar edición"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn-edit"
                          onClick={() => startEdit(f)}
                          title="Editar límites"
                          aria-label={`Editar límites ${f.color}`}
                          disabled={editingId !== null}
                        >
                          ✏️
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SemaforoNeumaticoView;
