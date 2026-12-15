import { Router } from 'express';
import {
  createProdAseoCcosto,
  deleteProdAseoCcosto,
  getAllProdAseoCcosto,
  updateProdAseoCcosto,
} from '../controllers/prodAseoCcostoController.js';

const router = Router();

/**
 * @route GET /api/prod-aseo-ccosto
 * @desc  Catálogo tbl_23 (Casino, talleres, oficinas, etc.)
 */
router.get('/', getAllProdAseoCcosto);
router.post('/', createProdAseoCcosto);
router.put('/:id', updateProdAseoCcosto);
router.delete('/:id', deleteProdAseoCcosto);

export default router;
