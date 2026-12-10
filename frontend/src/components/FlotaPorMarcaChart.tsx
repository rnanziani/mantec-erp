import React from 'react';
import './FlotaPorMarcaChart.css';

export interface MaquinaResumen {
  fabricante_11?: string | null;
  tipo_11?: string | null;
  anofabricacion_11?: number | null;
}

export interface ResumenMarca {
  marca: string;
  unidades: number;
  porcentaje: number;
  anoPromedio: number | null;
  anoMin: number | null;
  anoMax: number | null;
}

const PALETA = ['#1f3a5f', '#6b88a8', '#a9b8c9', '#d0d8e2', '#4a5d73', '#8c99a8'];
const RADIO = 80;
const CIRCUNFERENCIA = 2 * Math.PI * RADIO;
const SEPARACION = 2;

export function normalizarTexto(s?: string | null, vacio = 'Sin dato'): string {
  const t = (s || '').trim().toLowerCase();
  return t ? t.replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : vacio;
}

const formatPct = (n: number) => `${n.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const formatAno = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('es-CL', { maximumFractionDigits: 1, useGrouping: false });

export function resumirPorMarca(maquinas: MaquinaResumen[]): ResumenMarca[] {
  const grupos = new Map<string, number[]>();
  const conteo = new Map<string, number>();
  for (const m of maquinas) {
    const marca = normalizarTexto(m.fabricante_11, 'Sin marca');
    conteo.set(marca, (conteo.get(marca) || 0) + 1);
    if (!grupos.has(marca)) grupos.set(marca, []);
    if (m.anofabricacion_11) grupos.get(marca)!.push(Number(m.anofabricacion_11));
  }
  const total = maquinas.length || 1;
  return Array.from(conteo.entries())
    .map(([marca, unidades]) => {
      const anos = grupos.get(marca) || [];
      return {
        marca,
        unidades,
        porcentaje: (unidades / total) * 100,
        anoPromedio: anos.length ? anos.reduce((a, b) => a + b, 0) / anos.length : null,
        anoMin: anos.length ? Math.min(...anos) : null,
        anoMax: anos.length ? Math.max(...anos) : null,
      };
    })
    .sort((a, b) => b.unidades - a.unidades);
}

interface Props {
  maquinas: MaquinaResumen[];
  descripcionFiltros?: string;
}

/**
 * Imprime un nodo en un iframe aislado: las reglas `@media print` globales de otras
 * pantallas (p. ej. `body * { visibility: hidden !important }`) no lo afectan.
 */
function imprimirNodo(node: HTMLElement, titulo: string): void {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    iframe.remove();
    return;
  }

  const estilos = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((n) => n.outerHTML)
    .join('');

  doc.open();
  doc.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
    <base href="${document.baseURI}"><title>${titulo}</title>${estilos}
    <style>html,body{margin:0;background:#fff;} body *{visibility:visible !important;}</style>
    </head><body>${node.outerHTML}</body></html>`);
  doc.close();

  const quitar = () => window.setTimeout(() => iframe.remove(), 500);
  const links = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
  Promise.all(
    links.map((l) => (l.sheet ? Promise.resolve() : new Promise<void>((ok) => {
      l.onload = () => ok();
      l.onerror = () => ok();
    })))
  ).then(() => {
    win.onafterprint = quitar;
    win.focus();
    win.print();
    window.setTimeout(() => iframe.isConnected && iframe.remove(), 60_000);
  });
}

const FlotaPorMarcaChart: React.FC<Props> = ({ maquinas, descripcionFiltros }) => {
  const chartRef = React.useRef<HTMLElement>(null);
  const resumen = React.useMemo(() => resumirPorMarca(maquinas), [maquinas]);
  const total = maquinas.length;

  const colorDe = React.useMemo(() => {
    const mapa = new Map<string, string>();
    resumen.forEach((r, i) => mapa.set(r.marca, PALETA[i % PALETA.length]));
    return (marca: string) => mapa.get(marca) || PALETA[0];
  }, [resumen]);

  const porTipo = React.useMemo(() => {
    const tipos = new Map<string, Map<string, number>>();
    for (const m of maquinas) {
      const tipo = normalizarTexto(m.tipo_11, 'Sin tipo');
      const marca = normalizarTexto(m.fabricante_11, 'Sin marca');
      if (!tipos.has(tipo)) tipos.set(tipo, new Map());
      const fila = tipos.get(tipo)!;
      fila.set(marca, (fila.get(marca) || 0) + 1);
    }
    return Array.from(tipos.entries())
      .map(([tipo, marcas]) => ({
        tipo,
        marcas,
        total: Array.from(marcas.values()).reduce((a, b) => a + b, 0),
      }))
      .sort((a, b) => b.total - a.total);
  }, [maquinas]);

  if (total === 0) {
    return <p className="fleet-chart-empty">No hay máquinas con los filtros aplicados.</p>;
  }

  const maxTipo = Math.max(...porTipo.map((t) => t.total));
  const anos = maquinas.map((m) => m.anofabricacion_11).filter((a): a is number => Boolean(a));
  const anoPromedioFlota = anos.length ? anos.reduce((a, b) => a + b, 0) / anos.length : null;
  const anoMasAntiguo = anos.length ? Math.min(...anos) : null;

  const segmentos = resumen.reduce<Array<ResumenMarca & { largo: number; offset: number }>>((acc, r) => {
    const previo = acc.length ? acc[acc.length - 1] : null;
    const inicio = previo ? previo.offset + previo.largo + (resumen.length > 1 ? SEPARACION : 0) : 0;
    const largo = Math.max(0, (r.unidades / total) * CIRCUNFERENCIA - (resumen.length > 1 ? SEPARACION : 0));
    acc.push({ ...r, largo, offset: inicio });
    return acc;
  }, []);

  const textoDona = resumen.map((r) => `${r.marca} ${formatPct(r.porcentaje)}`).join(', ');

  return (
    <section ref={chartRef} className="fleet-chart" aria-label="Composición de la flota por marca">
      <header className="fleet-chart-header">
        <div className="fleet-chart-header-text">
          <h3>Composición de la flota por marca</h3>
          <p>{total} máquinas · {descripcionFiltros || 'Sin filtros'}</p>
          <p className="fleet-chart-print-only">
            Generado el {new Date().toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })} · Mantec ERP
          </p>
        </div>
        <button type="button" className="btn-secondary fleet-chart-print-btn" onClick={() => chartRef.current && imprimirNodo(chartRef.current, 'Composición de la flota por marca')}>
          🖨️ Imprimir / PDF
        </button>
      </header>

      <div className="fleet-chart-hero">
        <div className="fleet-chart-donut">
          <svg viewBox="0 0 200 200" role="img" aria-label={`Gráfico de dona: ${textoDona}`}>
            <g transform="rotate(-90 100 100)" fill="none" strokeWidth={26}>
              {segmentos.map((s) => (
                <circle
                  key={s.marca}
                  cx={100}
                  cy={100}
                  r={RADIO}
                  stroke={colorDe(s.marca)}
                  strokeDasharray={`${s.largo} ${CIRCUNFERENCIA}`}
                  strokeDashoffset={-s.offset}
                >
                  <title>{`${s.marca}: ${s.unidades} (${formatPct(s.porcentaje)})`}</title>
                </circle>
              ))}
            </g>
            <text x={100} y={98} textAnchor="middle" className="fleet-chart-donut-total">{total}</text>
            <text x={100} y={118} textAnchor="middle" className="fleet-chart-donut-label">máquinas</text>
          </svg>
        </div>

        <ul className="fleet-chart-brands">
          {resumen.map((r, i) => (
            <li key={r.marca} className={i === 0 ? 'fleet-chart-brand fleet-chart-brand-lead' : 'fleet-chart-brand'}>
              <div className="fleet-chart-brand-top">
                <span className="fleet-chart-brand-name">
                  <i className="fleet-chart-dot" style={{ background: colorDe(r.marca) }} aria-hidden="true" />
                  {r.marca}
                </span>
                <span className="fleet-chart-brand-values">
                  <span className="fleet-chart-brand-units">{r.unidades} un.</span>
                  <span className="fleet-chart-brand-pct">{formatPct(r.porcentaje)}</span>
                </span>
              </div>
              <div className="fleet-chart-bar" aria-hidden="true">
                <span style={{ width: `${r.porcentaje}%`, background: colorDe(r.marca) }} />
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="fleet-chart-stats">
        <div><strong>{total}</strong><span>Máquinas</span></div>
        <div><strong>{resumen.length}</strong><span>Marcas</span></div>
        <div><strong>{formatAno(anoPromedioFlota)}</strong><span>Año promedio</span></div>
        <div><strong>{anoMasAntiguo ?? '—'}</strong><span>Año más antiguo</span></div>
      </div>

      <h4 className="fleet-chart-subtitle">Marca por tipo de servicio (unidades)</h4>
      <div className="fleet-chart-legend">
        {resumen.map((r) => (
          <span key={r.marca}>
            <i className="fleet-chart-dot" style={{ background: colorDe(r.marca) }} aria-hidden="true" />
            {r.marca}
          </span>
        ))}
      </div>
      <div className="fleet-chart-stacks">
        {porTipo.map((t) => (
          <div key={t.tipo} className="fleet-chart-stack-row">
            <span className="fleet-chart-stack-label">{t.tipo}</span>
            <div
              className="fleet-chart-stack-bar"
              role="img"
              aria-label={`${t.tipo}: ${resumen
                .filter((r) => t.marcas.get(r.marca))
                .map((r) => `${r.marca} ${t.marcas.get(r.marca)}`)
                .join(', ')}`}
            >
              {resumen.map((r) => {
                const n = t.marcas.get(r.marca) || 0;
                if (!n) return null;
                return (
                  <span
                    key={r.marca}
                    style={{ width: `${(n / maxTipo) * 100}%`, background: colorDe(r.marca) }}
                    title={`${r.marca}: ${n}`}
                  />
                );
              })}
            </div>
            <span className="fleet-chart-stack-total">{t.total}</span>
          </div>
        ))}
      </div>

      <h4 className="fleet-chart-subtitle">Detalle por marca</h4>
      <div className="fleet-chart-table-wrap">
        <table className="fleet-chart-table">
          <thead>
            <tr>
              <th scope="col">Marca</th>
              <th scope="col">Unidades</th>
              <th scope="col">% flota</th>
              <th scope="col">Año prom.</th>
              <th scope="col">Rango años</th>
            </tr>
          </thead>
          <tbody>
            {resumen.map((r) => (
              <tr key={r.marca}>
                <td>{r.marca}</td>
                <td>{r.unidades}</td>
                <td>{formatPct(r.porcentaje)}</td>
                <td>{formatAno(r.anoPromedio)}</td>
                <td>{r.anoMin === null ? '—' : `${r.anoMin}–${r.anoMax}`}</td>
              </tr>
            ))}
            <tr className="fleet-chart-total-row">
              <td>Total</td>
              <td>{total}</td>
              <td>100%</td>
              <td>{formatAno(anoPromedioFlota)}</td>
              <td>{anoMasAntiguo === null ? '—' : `${anoMasAntiguo}–${Math.max(...anos)}`}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default FlotaPorMarcaChart;
