import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export const FOTO_MAX_BYTES = 600 * 1024;
export const FOTO_ORIGINAL_MAX_BYTES = 8 * 1024 * 1024;

export type FotoGuardada = {
  foto_archivo_79: string | null;
  foto_mini_79: string | null;
  foto_bytes_79: number | null;
  foto_tipo_79: string | null;
  foto_en_79: Date | string | null;
};

export function raizFotos(): string {
  const desdeEnv = process.env.UPLOAD_DIR?.trim();
  if (desdeEnv) return desdeEnv;
  if (process.env.NODE_ENV === 'production') return '/var/data';
  return path.resolve(process.cwd(), 'uploads');
}

export function codigoPosicionSeguro(codigo: string): string {
  const limpio = String(codigo || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!limpio) throw new Error('Código de posición inválido');
  return limpio;
}

export function carpetaActa(idActa: number): string {
  return path.join(raizFotos(), 'llantas', String(idActa));
}

export function carpetaBaja(idActa: number): string {
  return path.join(raizFotos(), 'bajas', String(idActa));
}

export function rutasFoto(idActa: number, codigoPosicion: string): { foto: string; mini: string; relativa: string; relativaMini: string } {
  const codigo = codigoPosicionSeguro(codigoPosicion);
  const relativa = path.posix.join('llantas', String(idActa), `${codigo}.jpg`);
  const relativaMini = path.posix.join('llantas', String(idActa), `${codigo}-mini.jpg`);
  return {
    foto: path.join(raizFotos(), 'llantas', String(idActa), `${codigo}.jpg`),
    mini: path.join(raizFotos(), 'llantas', String(idActa), `${codigo}-mini.jpg`),
    relativa,
    relativaMini,
  };
}

export function tipoImagen(buffer: Buffer): 'image/jpeg' | 'image/png' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  return null;
}

export async function guardarFotoLlanta(
  idActa: number,
  codigoPosicion: string,
  buffer: Buffer
): Promise<{ relativa: string; relativaMini: string; bytes: number }> {
  const rutas = rutasFoto(idActa, codigoPosicion);
  await fs.promises.mkdir(path.dirname(rutas.foto), { recursive: true });
  const foto = await sharp(buffer).rotate().jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  if (foto.length > FOTO_MAX_BYTES) {
    throw new Error('La foto supera 600 KB después de prepararla. Tome otra más cerca del daño.');
  }
  const mini = await sharp(foto)
    .resize({ width: 240, height: 240, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer();
  await fs.promises.writeFile(rutas.foto, foto);
  await fs.promises.writeFile(rutas.mini, mini);
  return { relativa: rutas.relativa, relativaMini: rutas.relativaMini, bytes: foto.length };
}

export async function borrarFotoPosicion(idActa: number, codigoPosicion: string): Promise<void> {
  const rutas = rutasFoto(idActa, codigoPosicion);
  await Promise.allSettled([fs.promises.unlink(rutas.foto), fs.promises.unlink(rutas.mini)]);
}

export function rutasFotoBaja(
  idActa: number,
  codigoDano: string
): { foto: string; mini: string; relativa: string; relativaMini: string } {
  const codigo = codigoPosicionSeguro(codigoDano);
  const relativa = path.posix.join('bajas', String(idActa), `${codigo}.jpg`);
  const relativaMini = path.posix.join('bajas', String(idActa), `${codigo}-mini.jpg`);
  return {
    foto: path.join(raizFotos(), 'bajas', String(idActa), `${codigo}.jpg`),
    mini: path.join(raizFotos(), 'bajas', String(idActa), `${codigo}-mini.jpg`),
    relativa,
    relativaMini,
  };
}

export async function guardarFotoBaja(
  idActa: number,
  codigoDano: string,
  buffer: Buffer
): Promise<{ relativa: string; relativaMini: string; bytes: number }> {
  const rutas = rutasFotoBaja(idActa, codigoDano);
  await fs.promises.mkdir(path.dirname(rutas.foto), { recursive: true });
  const foto = await sharp(buffer).rotate().jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  if (foto.length > FOTO_MAX_BYTES) {
    throw new Error('La foto supera 600 KB después de prepararla. Tome otra más cerca del daño.');
  }
  const mini = await sharp(foto)
    .resize({ width: 240, height: 240, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer();
  await fs.promises.writeFile(rutas.foto, foto);
  await fs.promises.writeFile(rutas.mini, mini);
  return { relativa: rutas.relativa, relativaMini: rutas.relativaMini, bytes: foto.length };
}

export async function borrarFotoBaja(idActa: number, codigoDano: string): Promise<void> {
  const rutas = rutasFotoBaja(idActa, codigoDano);
  await Promise.allSettled([fs.promises.unlink(rutas.foto), fs.promises.unlink(rutas.mini)]);
}

export async function borrarFotosActa(idActa: number): Promise<void> {
  await fs.promises.rm(carpetaActa(idActa), { recursive: true, force: true });
  await fs.promises.rm(carpetaBaja(idActa), { recursive: true, force: true });
}

export function rutaAbsolutaFoto(relativa: string | null | undefined): string | null {
  if (!relativa) return null;
  const normal = relativa.replace(/\\/g, '/');
  if ((!normal.startsWith('llantas/') && !normal.startsWith('bajas/')) || normal.includes('..')) return null;
  return path.join(raizFotos(), ...normal.split('/'));
}
