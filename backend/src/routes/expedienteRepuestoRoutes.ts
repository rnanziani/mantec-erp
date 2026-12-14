import { Router } from 'express';
import {
  createExpediente,
  crearInstalacion,
  deleteExpediente,
  generarFichaExpedientePDF,
  generarReportePDF,
  getAllExpedientes,
  getAuditoriaDuplicados,
  getExpedienteById,
  getGarantiasExpediente,
  getReporteDatos,
  getResumenExpedientes,
  updateExpediente,
} from '../controllers/expedienteRepuestoController.js';

const router = Router();

router.get('/', getAllExpedientes);
router.get('/resumen', getResumenExpedientes);
router.get('/garantias', getGarantiasExpediente);
router.get('/auditoria-duplicados', getAuditoriaDuplicados);
router.get('/reporte/datos', getReporteDatos);
router.get('/reporte/pdf', generarReportePDF);
router.get('/:id/pdf', generarFichaExpedientePDF);
router.get('/:id', getExpedienteById);
router.post('/', createExpediente);
router.post('/:id/instalaciones', crearInstalacion);
router.put('/:id', updateExpediente);
router.delete('/:id', deleteExpediente);

export default router;
