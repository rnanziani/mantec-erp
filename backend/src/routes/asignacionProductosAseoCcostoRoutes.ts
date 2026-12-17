import { Router } from 'express';
import {
  getAllAsignaciones,
  getAsignacionById,
  createAsignacion,
  updateAsignacion,
  deleteAsignacion,
  getDetallesAsignacion,
  getReporteDatos,
  generarReportePDF,
  generarReportePdfInsumo,
} from '../controllers/asignacionProductosAseoCcostoController.js';

const router = Router();

router.get('/reporte/datos', getReporteDatos);
router.get('/reporte/pdf', generarReportePDF);
router.get('/reporte/pdf-insumo', generarReportePdfInsumo);
router.get('/:id/detalles', getDetallesAsignacion);
router.get('/', getAllAsignaciones);
router.get('/:id', getAsignacionById);
router.post('/', createAsignacion);
router.put('/:id', updateAsignacion);
router.delete('/:id', deleteAsignacion);

export default router;
