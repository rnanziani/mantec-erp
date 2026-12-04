import { Router } from 'express';
import {
  getAllPresionNeumatico,
  getPresionNeumaticoById,
  updatePresionNeumatico,
} from '../controllers/presionNeumaticoController.js';

const router = Router();

// Catálogo fijo: solo lectura + actualización de límites (sin POST/DELETE)
router.get('/', getAllPresionNeumatico);
router.get('/:id', getPresionNeumaticoById);
router.put('/:id', updatePresionNeumatico);

export default router;
