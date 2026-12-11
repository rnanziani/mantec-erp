import { Router } from 'express';
import {
  getAllMaquinas,
  getMaquinaById,
  createMaquina,
  updateMaquina,
  deleteMaquina,
  getReporteMaquinasPdf,
  getCatalogosMaquina,
  getFichaMaquina,
  getFichaMaquinaPdf
} from '../controllers/maquinaController.js';

const router = Router();

/**
 * @route   GET /api/maquinas
 * @desc    Obtener todas las máquinas
 * @access  Public
 */
router.get('/', getAllMaquinas);

/**
 * @route   GET /api/maquinas/reporte/pdf
 * @desc    PDF del listado (ids en el orden de la vista previa)
 */
router.get('/reporte/pdf', getReporteMaquinasPdf);

/**
 * @route   GET /api/maquinas/catalogos
 * @desc    Generaciones y tipos de embrague para la ficha técnica
 */
router.get('/catalogos', getCatalogosMaquina);

/**
 * @route   GET /api/maquinas/ficha/:id  (y /ficha/:id/pdf)
 * @desc    Hoja de vida: identificación, ficha técnica e historial de repuestos
 * @access  Permiso MENU_MANTENEDORES_MAQUINAS (también para lectura)
 */
router.get('/ficha/:id', getFichaMaquina);
router.get('/ficha/:id/pdf', getFichaMaquinaPdf);

/**
 * @route   GET /api/maquinas/:id
 * @desc    Obtener una máquina por ID
 * @access  Public
 */
router.get('/:id', getMaquinaById);

/**
 * @route   POST /api/maquinas
 * @desc    Crear una nueva máquina
 * @access  Public
 */
router.post('/', createMaquina);

/**
 * @route   PUT /api/maquinas/:id
 * @desc    Actualizar una máquina
 * @access  Public
 */
router.put('/:id', updateMaquina);

/**
 * @route   DELETE /api/maquinas/:id
 * @desc    Eliminar una máquina (soft delete)
 * @access  Public
 */
router.delete('/:id', deleteMaquina);

export default router;
