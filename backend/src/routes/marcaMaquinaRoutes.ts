import { Router } from 'express';
import {
  createMarcaMaquina,
  deleteMarcaMaquina,
  getAllMarcasMaquina,
  getMarcaMaquinaById,
  updateMarcaMaquina,
} from '../controllers/marcaMaquinaController.js';

const router = Router();

router.get('/', getAllMarcasMaquina);
router.get('/:id', getMarcaMaquinaById);
router.post('/', createMarcaMaquina);
router.put('/:id', updateMarcaMaquina);
router.delete('/:id', deleteMarcaMaquina);

export default router;
