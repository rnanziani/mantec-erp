import { Router } from 'express';
import { getAllProdAseoCcosto } from '../controllers/prodAseoCcostoController.js';

const router = Router();

/**
 * @route GET /api/prod-aseo-ccosto
 * @desc  Catálogo tbl_23 (Casino, talleres, oficinas, etc.)
 */
router.get('/', getAllProdAseoCcosto);

export default router;
