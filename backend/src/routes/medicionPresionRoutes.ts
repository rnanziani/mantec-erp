import { Router } from 'express';
import {
  listMedicionesPresion,
  getMedicionPresionById,
  createMedicionPresion,
  deleteMedicionPresion,
  evaluarPresion,
} from '../controllers/medicionPresionController.js';

const router = Router();

router.get('/evaluar', evaluarPresion);
router.get('/', listMedicionesPresion);
router.get('/:id', getMedicionPresionById);
router.post('/', createMedicionPresion);
router.delete('/:id', deleteMedicionPresion);

export default router;
