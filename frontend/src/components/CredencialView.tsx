import React, { useEffect, useMemo, useRef, useState } from 'react';
import './BodegaView.css';
import './CredencialView.css';
import SearchableSelect from './shared/SearchableSelect';
import { apiFetch } from '../lib/apiClient';
import QRCode from 'qrcode';
import { formatRut, validateRut } from '../utils/rutValidator';
import { showError } from '../utils/swal';

const LOGO = '/credencial/logo-transantin.png';

const CARD_CSS = `
.credential-card {
  width: 85.6mm;
  height: 53.98mm;
  box-sizing: border-box;
  background: #ffffff;
  color: #10233f;
  font-family: "Segoe UI", system-ui, sans-serif;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border-radius: 3.2mm;
  box-shadow: 0 10px 24px rgba(16, 35, 63, 0.16);
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.credential-head {
  display: flex;
  align-items: center;
  gap: 2mm;
  /* 12 mm (el alto del logo): la franja queda 7 mm más corta y el wordmark sigue entero. */
  min-height: 12mm;
  padding: 0 3mm;
}
.credential-logo {
  height: 12mm;
  width: auto;
  max-width: 48mm;
  object-fit: contain;
  object-position: left center;
}
.credential-pase {
  margin-left: auto;
  max-width: 36mm;
  background: #0f4c8a;
  color: #ffffff;
  border-radius: 99px;
  padding: 1.1mm 2.2mm;
  font-size: 2.2mm;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-align: center;
  line-height: 1.15;
  text-transform: uppercase;
}
.credential-rule {
  height: 1.3mm;
  background: #0f4c8a;
  flex: none;
}
.credential-body {
  flex: 1;
  display: flex;
  gap: 3mm;
  /* La franja ya subió este bloque 7 mm; 2 mm lo dejan en los 5 mm pedidos. */
  margin-top: 2mm;
  padding: 2.2mm 3.2mm 2mm;
  min-width: 0;
  min-height: 0;
}
.credential-photo,
.credential-photo-empty {
  width: 22mm;
  height: 28mm;
  flex: none;
  border-radius: 1.6mm;
  background: #e7eef6;
}
.credential-photo {
  object-fit: cover;
}
.credential-photo-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6b7c90;
  font-size: 2.6mm;
  border: 0.25mm dashed #b7c5d6;
  box-sizing: border-box;
}
.credential-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.credential-qr {
  width: 22mm;
  height: 22mm;
  flex: none;
  align-self: center;
  margin-left: auto;
  background: #ffffff;
}
.credential-qr img {
  width: 22mm;
  height: 22mm;
  display: block;
}
.credential-qr span {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22mm;
  height: 22mm;
  box-sizing: border-box;
  border: 0.25mm dashed #b7c5d6;
  border-radius: 1.2mm;
  color: #6b7c90;
  font-size: 2.6mm;
}
.credential-last {
  margin: 0;
  font-size: 3.1mm;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  line-height: 1.1;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.credential-first {
  margin: 0.4mm 0 0;
  font-size: 4.6mm;
  font-weight: 800;
  text-transform: uppercase;
  line-height: 1.05;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.credential-muted {
  color: #9aa8b8;
  font-weight: 600;
}
.credential-role {
  margin: 1.2mm 0 0;
  color: #0f4c8a;
  font-size: 3mm;
  font-weight: 700;
  line-height: 1.15;
}
.credential-role.credential-muted {
  color: #9aa8b8;
  font-weight: 600;
}
.credential-meta {
  margin-top: 1.4mm;
  font-size: 2.7mm;
  line-height: 1.25;
}
.credential-meta div + div {
  margin-top: 0.7mm;
}
.credential-meta span {
  display: block;
  color: #6b7c90;
  font-size: 2mm;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.credential-foot {
  height: 3.2mm;
  background: #0f4c8a;
  flex: none;
}
`;

const PASES = [
  { value: 'PASE LIBERADO', label: 'Pase liberado' },
  { value: 'FUNCIONARIO/A', label: 'Funcionario/a' },
] as const;

interface Cargo {
  idcargo_14: number;
  cargo_14: string;
}

interface Trabajador {
  idtrabajador_06: number;
  ruttrabajador_06: string;
  nombre_06: string;
  apaterno_06: string;
  amaterno_06: string;
  estado_06: boolean;
  idcargo_06?: number | null;
  nombre_cargo?: string;
}

function fechaVisible(iso: string): string {
  if (!iso) return 'Sin vencimiento';
  const [anio, mes, dia] = iso.split('-');
  if (!anio || !mes || !dia) return iso;
  return `${dia}-${mes}-${anio}`;
}

function leerFoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la foto'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('La foto no es una imagen válida'));
      img.onload = () => {
        const max = 480;
        const escala = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * escala));
        canvas.height = Math.max(1, Math.round(img.height * escala));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const CredencialView: React.FC = () => {
  const cardRef = useRef<HTMLElement>(null);
  const [trabajadores, setTrabajadores] = useState<Trabajador[]>([]);
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [idTrabajador, setIdTrabajador] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [rut, setRut] = useState('');
  const [idCargo, setIdCargo] = useState('');
  const [vence, setVence] = useState('');
  const [pase, setPase] = useState<(typeof PASES)[number]['value']>('PASE LIBERADO');
  const [foto, setFoto] = useState('');
  const [qrSrc, setQrSrc] = useState('');

  useEffect(() => {
    let vivo = true;
    apiFetch('/trabajadores')
      .then((res) => res.json())
      .then((data: { success?: boolean; data?: Trabajador[] }) => {
        if (!vivo || !data.success || !Array.isArray(data.data)) return;
        setTrabajadores(data.data.filter((t) => t.estado_06 !== false));
      })
      .catch(() => {
        /* La credencial igual se puede escribir a mano. */
      });
    apiFetch('/cargos')
      .then((res) => res.json())
      .then((data: { success?: boolean; data?: Cargo[] }) => {
        if (!vivo || !data.success || !Array.isArray(data.data)) return;
        setCargos(data.data);
      })
      .catch(() => {
        /* Sin el catálogo el combo queda vacío. */
      });
    return () => {
      vivo = false;
    };
  }, []);

  const opciones = useMemo(
    () => trabajadores.map((t) => {
      const nombre = [t.apaterno_06, t.amaterno_06, t.nombre_06].filter(Boolean).join(' ');
      return {
        value: String(t.idtrabajador_06),
        label: nombre,
        keywords: t.ruttrabajador_06 || '',
      };
    }),
    [trabajadores]
  );

  const opcionesCargo = useMemo(
    () => cargos.map((c) => ({
      value: String(c.idcargo_14),
      label: c.cargo_14,
    })),
    [cargos]
  );

  const cargoVisible = cargos.find((c) => String(c.idcargo_14) === idCargo)?.cargo_14 || '';

  useEffect(() => {
    if (!validateRut(rut)) {
      setQrSrc('');
      return;
    }
    let vivo = true;
    const texto = formatRut(rut);
    QRCode.toDataURL(texto, {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 280,
      color: { dark: '#000000', light: '#ffffff' },
    }).then((url) => {
      if (vivo) setQrSrc(url);
    }).catch(() => {
      if (vivo) setQrSrc('');
    });
    return () => {
      vivo = false;
    };
  }, [rut]);

  const elegirTrabajador = (value: string) => {
    setIdTrabajador(value);
    const persona = trabajadores.find((t) => String(t.idtrabajador_06) === value);
    if (!persona) return;
    setNombres(persona.nombre_06 || '');
    setApellidos([persona.apaterno_06, persona.amaterno_06].filter(Boolean).join(' '));
    setRut(persona.ruttrabajador_06 || '');
    const porId = persona.idcargo_06 ? String(persona.idcargo_06) : '';
    const porNombre = cargos.find(
      (c) => c.cargo_14.trim().toLowerCase() === (persona.nombre_cargo || '').trim().toLowerCase()
    );
    setIdCargo(porId || (porNombre ? String(porNombre.idcargo_14) : ''));
  };

  const onFoto = async (file: File | undefined) => {
    if (!file) {
      setFoto('');
      return;
    }
    if (!/^image\/(jpeg|png)$/.test(file.type)) {
      await showError('Foto', 'Usa un archivo JPG o PNG.');
      return;
    }
    try {
      setFoto(await leerFoto(file));
    } catch (error) {
      await showError('Foto', error instanceof Error ? error.message : 'No se pudo usar esa foto');
    }
  };

  const limpiar = () => {
    setIdTrabajador('');
    setNombres('');
    setApellidos('');
    setRut('');
    setIdCargo('');
    setVence('');
    setPase('PASE LIBERADO');
    setFoto('');
  };

  const imprimir = () => {
    const card = cardRef.current;
    if (!card) return;
    const win = window.open('', 'credencial-zxp', 'popup,width=900,height=520');
    if (!win) {
      void showError(
        'Impresión',
        'El navegador bloqueó la ventana. Permite ventanas emergentes para este sitio y vuelve a pulsar Imprimir.'
      );
      return;
    }
    const clone = card.cloneNode(true) as HTMLElement;
    const originales = [...card.querySelectorAll('img')];
    const copias = [...clone.querySelectorAll('img')];
    originales.forEach((img, i) => {
      copias[i]?.setAttribute('src', img.currentSrc || img.src);
    });
    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Credencial TranSantin</title>
  <style>
    ${CARD_CSS}
    @page { size: 85.6mm 53.98mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .credential-card { box-shadow: none; border-radius: 0; }
  </style>
</head>
<body>${clone.outerHTML}</body>
</html>`);
    win.document.close();
    const lanzar = () => {
      win.focus();
      win.print();
    };
    const imagenes = [...win.document.images];
    if (imagenes.length === 0) {
      lanzar();
      return;
    }
    let pendientes = imagenes.length;
    const lista = () => {
      pendientes -= 1;
      if (pendientes <= 0) lanzar();
    };
    imagenes.forEach((img) => {
      if (img.complete) lista();
      else {
        img.addEventListener('load', lista);
        img.addEventListener('error', lista);
      }
    });
  };

  const nombreVisible = nombres.trim();
  const apellidoVisible = apellidos.trim();
  const altFoto = `Foto de ${nombreVisible || 'la credencial'}`;

  return (
    <div className="bodega-view">
      <style id="credencial-card-css">{CARD_CSS}</style>
      <div className="view-header">
        <h2>Credenciales</h2>
        <div className="view-header-actions">
          <button type="button" className="btn-secondary" onClick={limpiar}>Limpiar</button>
          <button type="button" className="btn-primary" onClick={imprimir}>Imprimir credencial</button>
        </div>
      </div>

      <p className="credential-help">
        La Zebra ZXP Series 1 imprime esta tarjeta por el driver de Windows. En el cuadro de
        impresión elige esa impresora, papel CR80 (85,6 × 54 mm), márgenes en 0, escala 100 %
        y gráficos de fondo activados. La foto no se guarda: queda solo en esta pantalla.
        El cuadro de la derecha es un QR de 22 mm con el RUT, para leerlo con un lector.
      </p>

      <div className="credential-layout">
        <form className="form-container" onSubmit={(event) => event.preventDefault()}>
          <div className="form-group">
            <label htmlFor="credencial-trabajador">Trabajador</label>
            <SearchableSelect
              id="credencial-trabajador"
              value={idTrabajador}
              onChange={elegirTrabajador}
              options={opciones}
              placeholder="Buscar por nombre o RUT, o escribir a mano"
              aria-label="Trabajador"
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="credencial-nombres">Nombre(s)</label>
              <input
                id="credencial-nombres"
                type="text"
                value={nombres}
                onChange={(event) => setNombres(event.target.value)}
                autoComplete="given-name"
                placeholder="Ingrese su nombre"
              />
            </div>
            <div className="form-group">
              <label htmlFor="credencial-apellidos">Apellidos</label>
              <input
                id="credencial-apellidos"
                type="text"
                value={apellidos}
                onChange={(event) => setApellidos(event.target.value)}
                autoComplete="family-name"
                placeholder="Ingrese su apellido"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="credencial-rut">RUT</label>
              <input
                id="credencial-rut"
                type="text"
                value={rut}
                onChange={(event) => setRut(event.target.value)}
                onBlur={() => {
                  if (rut.replace(/\D/g, '').length >= 7) setRut(formatRut(rut));
                }}
                inputMode="text"
                autoComplete="off"
                placeholder="Ingrese su RUT"
              />
            </div>
            <div className="form-group">
              <label htmlFor="credencial-cargo">Cargo / rol</label>
              <SearchableSelect
                id="credencial-cargo"
                value={idCargo}
                onChange={setIdCargo}
                options={opcionesCargo}
                placeholder="Seleccione un cargo"
                aria-label="Cargo"
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="credencial-vence">Válido hasta</label>
              <input
                id="credencial-vence"
                type="date"
                value={vence}
                onChange={(event) => setVence(event.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="credencial-pase">Tipo de pase</label>
              <select
                id="credencial-pase"
                value={pase}
                onChange={(event) => setPase(event.target.value as (typeof PASES)[number]['value'])}
              >
                {PASES.map((opcion) => (
                  <option key={opcion.value} value={opcion.value}>{opcion.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="credencial-foto">Foto (JPG o PNG)</label>
            <input
              id="credencial-foto"
              type="file"
              accept="image/jpeg,image/png"
              onChange={(event) => {
                void onFoto(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
        </form>

        <section className="credential-preview-panel" aria-label="Vista previa de la credencial">
          <h3>Vista previa CR80</h3>
          <div className="credential-stage">
            <article className="credential-card" ref={cardRef}>
              <header className="credential-head">
                <img className="credential-logo" src={LOGO} alt="TranSantin" />
                <div className="credential-pase">{pase}</div>
              </header>
              <div className="credential-rule" />
              <div className="credential-body">
                {foto ? (
                  <img className="credential-photo" src={foto} alt={altFoto} />
                ) : (
                  <div className="credential-photo-empty">Foto</div>
                )}
                <div className="credential-text">
                  <p className={apellidoVisible ? 'credential-last' : 'credential-last credential-muted'}>
                    {apellidoVisible || 'Apellidos'}
                  </p>
                  <p className={nombreVisible ? 'credential-first' : 'credential-first credential-muted'}>
                    {nombreVisible || 'Nombre'}
                  </p>
                  <p className={cargoVisible ? 'credential-role' : 'credential-role credential-muted'}>
                    {cargoVisible || 'Cargo'}
                  </p>
                  <div className="credential-meta">
                    <div>
                      <span>RUT</span>
                      {rut.trim() || '—'}
                    </div>
                    <div>
                      <span>Válido hasta</span>
                      {fechaVisible(vence)}
                    </div>
                  </div>
                </div>
                <div className="credential-qr">
                  {qrSrc ? (
                    <img src={qrSrc} alt={`Código QR del RUT ${formatRut(rut)}`} />
                  ) : (
                    <span>QR</span>
                  )}
                </div>
              </div>
              <footer className="credential-foot" />
            </article>
          </div>
          <div className="credential-actions">
            <button type="button" className="btn-primary" onClick={imprimir}>Imprimir credencial</button>
          </div>
        </section>
      </div>
    </div>
  );
};

export default CredencialView;
