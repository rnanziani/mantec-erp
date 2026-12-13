import { Capacitor } from '@capacitor/core';
import { Camera, CameraDirection, EncodingType } from '@capacitor/camera';

export function esAppTelefono(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function fotoCancelada(mensaje: string): boolean {
  return /cancel|no picture|no photo|no se tom/i.test(mensaje);
}

export async function tomarFotoTerreno(): Promise<File | null> {
  const permiso = await Camera.requestPermissions({ permissions: ['camera'] });
  if (permiso.camera !== 'granted' && permiso.camera !== 'limited') {
    throw new Error('El teléfono no autorizó la cámara. Active el permiso para fotografiar el daño.');
  }

  try {
    const foto = await Camera.takePhoto({
      quality: 80,
      targetWidth: 1600,
      targetHeight: 1600,
      correctOrientation: true,
      encodingType: EncodingType.JPEG,
      saveToGallery: false,
      cameraDirection: CameraDirection.Rear,
      editable: 'no',
    });
    if (!foto.webPath) throw new Error('La cámara no devolvió la foto.');
    const respuesta = await fetch(foto.webPath);
    const blob = await respuesta.blob();
    return new File([blob], 'dano.jpg', { type: blob.type || 'image/jpeg' });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : '';
    if (fotoCancelada(mensaje)) return null;
    throw err instanceof Error ? err : new Error('No se pudo abrir la cámara.');
  }
}
