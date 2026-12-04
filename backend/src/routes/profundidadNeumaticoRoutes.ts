import { Router } from 'express';
import {
  getAllProfundidadNeumatico,
  getProfundidadNeumaticoById,
  updateProfundidadNeumatico,
} from '../controllers/profundidadNeumaticoController.js';

const router = Router();

// Catálogo fijo: solo lectura + actualización de límites (sin POST/DELETE)
router.get('/', getAllProfundidadNeumatico);
router.get('/:id', getProfundidadNeumaticoById);
router.put('/:id', updateProfundidadNeumatico);

export default router;
