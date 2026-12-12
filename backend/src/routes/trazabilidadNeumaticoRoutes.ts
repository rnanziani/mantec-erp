import { Router } from 'express';
import {
  getAllTrazabilidadNeumatico,
  getDisponibilidadMontaje,
  getMaquinasCubiertas,
  getTrazabilidadNeumaticoById,
  createTrazabilidadNeumatico,
  updateTrazabilidadNeumatico,
  deleteTrazabilidadNeumatico,
  generarActaTrazabilidadPDF,
} from '../controllers/trazabilidadNeumaticoController.js';
import {
  servirFotoLlanta,
  servirMiniLlanta,
  subirFotoLlanta,
  uploadFotoLlanta,
} from '../controllers/fotoLlantaController.js';
import {
  servirFotoBaja,
  servirMiniBaja,
  subirFotoBaja,
} from '../controllers/fotoBajaController.js';

const router = Router();
router.get('/', getAllTrazabilidadNeumatico);
router.get('/disponibilidad', getDisponibilidadMontaje);
router.get('/maquinas-cubiertas', getMaquinasCubiertas);
router.get('/:id/acta-pdf', generarActaTrazabilidadPDF);
router.get('/:id/llantas/:idPosicion/foto-mini', servirMiniLlanta);
router.get('/:id/llantas/:idPosicion/foto', servirFotoLlanta);
router.post('/:id/llantas/:idPosicion/foto', (req, res, next) => {
  uploadFotoLlanta.single('foto')(req, res, (err: unknown) => {
    if (err) {
      const demasiado = typeof err === 'object' && err !== null && 'code' in err && err.code === 'LIMIT_FILE_SIZE';
      res.status(400).json({
        success: false,
        error: demasiado ? 'La foto supera 600 KB. Redúzcala antes de subirla.' : 'No se pudo recibir la foto',
      });
      return;
    }
    next();
  });
}, subirFotoLlanta);
router.get('/:id/bajas/:idDano/foto-mini', servirMiniBaja);
router.get('/:id/bajas/:idDano/foto', servirFotoBaja);
router.post('/:id/bajas/:idDano/foto', (req, res, next) => {
  uploadFotoLlanta.single('foto')(req, res, (err: unknown) => {
    if (err) {
      const demasiado = typeof err === 'object' && err !== null && 'code' in err && err.code === 'LIMIT_FILE_SIZE';
      res.status(400).json({
        success: false,
        error: demasiado ? 'La foto supera 600 KB. Redúzcala antes de subirla.' : 'No se pudo recibir la foto',
      });
      return;
    }
    next();
  });
}, subirFotoBaja);
router.get('/:id', getTrazabilidadNeumaticoById);
router.post('/', createTrazabilidadNeumatico);
router.put('/:id', updateTrazabilidadNeumatico);
router.delete('/:id', deleteTrazabilidadNeumatico);
export default router;
