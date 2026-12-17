import { Router } from 'express';
import {
  createRepuestoDanado,
  deleteRepuestoDanado,
  generarReporteCatalogoPdf,
  getAllRepuestosDanados,
  getRepuestoDanadoById,
  updateRepuestoDanado,
} from '../controllers/repuestoDanadoController.js';

const router = Router();

router.get('/reporte/pdf', generarReporteCatalogoPdf);
router.get('/', getAllRepuestosDanados);
router.get('/:id', getRepuestoDanadoById);
router.post('/', createRepuestoDanado);
router.put('/:id', updateRepuestoDanado);
router.delete('/:id', deleteRepuestoDanado);

export default router;
