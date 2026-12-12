const ORIGINAL_MAX = 8 * 1024 * 1024;
const REDUCIDA_MAX = 600 * 1024;
const LADO_MAX = 1600;

export async function reducirFotoLlanta(archivo: File): Promise<Blob> {
  if (archivo.size > ORIGINAL_MAX) {
    throw new Error('La foto original supera 8 MB. Tome otra o elija una más liviana.');
  }
  if (!/^image\/(jpeg|png|webp)$/i.test(archivo.type) && !/\.(jpe?g|png|webp)$/i.test(archivo.name)) {
    throw new Error('Use una foto JPEG o PNG.');
  }
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * escala));
  canvas.height = Math.max(1, Math.round(bitmap.height * escala));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar la foto.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const calidad of [0.72, 0.64, 0.56, 0.48]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', calidad));
    if (blob && blob.size <= REDUCIDA_MAX) return blob;
  }
  throw new Error('La foto sigue sobre 600 KB. Acérquese al daño y vuelva a tomarla.');
}
