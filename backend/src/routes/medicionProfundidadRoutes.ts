import { Router } from 'express';
import {
  listMedicionesProfundidad,
  getMedicionProfundidadById,
  createMedicionProfundidad,
  deleteMedicionProfundidad,
  evaluarProfundidad,
  resolverCodigoNeumatico,
} from '../controllers/medicionProfundidadController.js';

const router = Router();

// Rutas fijas antes de /:id
router.get('/evaluar', evaluarProfundidad);
router.get('/resolver-codigo/:codigo', resolverCodigoNeumatico);
router.get('/', listMedicionesProfundidad);
router.get('/:id', getMedicionProfundidadById);
router.post('/', createMedicionProfundidad);
router.delete('/:id', deleteMedicionProfundidad);

export default router;
