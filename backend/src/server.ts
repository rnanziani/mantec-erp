import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { pool, testConnection } from './db.js';
import { apiPermissionGuard } from './middleware/authMiddleware.js';
import { validateProductionSecrets } from './utils/safeError.js';
import marcasRoutes from './routes/marcasRoutes.js';
import alternadoresRoutes from './routes/alternadoresRoutes.js';
import estadoAlternadorRoutes from './routes/estadoAlternadorRoutes.js';
import maquinaRoutes from './routes/maquinaRoutes.js';
import tecnicoRoutes from './routes/tecnicoRoutes.js';
import cargoRoutes from './routes/cargoRoutes.js';
import ordenTrabajoRoutes from './routes/ordenTrabajoRoutes.js';
import bodegaRoutes from './routes/bodegaRoutes.js';
import tipoTransaccionRoutes from './routes/tipoTransaccionRoutes.js';
import existenciaRoutes from './routes/existenciaRoutes.js';
import transaccionRoutes from './routes/transaccionRoutes.js';
import trabajadorRoutes from './routes/trabajadorRoutes.js';
import empresaRoutes from './routes/empresaRoutes.js';
import productosAseoRoutes from './routes/productosAseoRoutes.js';
import asignacionProductosAseoRoutes from './routes/asignacionProductosAseoRoutes.js';
import prodAseoCcostoRoutes from './routes/prodAseoCcostoRoutes.js';
import asignacionProductosAseoCcostoRoutes from './routes/asignacionProductosAseoCcostoRoutes.js';
import asignacionPrendasRoutes from './routes/asignacionPrendasRoutes.js';
import responsableEntregaRoutes from './routes/responsableEntregaRoutes.js';
import authRoutes from './routes/authRoutes.js';
import usuarioRoutes from './routes/usuarioRoutes.js';
import sesionRoutes from './routes/sesionRoutes.js';
import nivelUsuarioRoutes from './routes/nivelUsuarioRoutes.js';
import permisoRoutes from './routes/permisoRoutes.js';
import nivelPermisoRoutes from './routes/nivelPermisoRoutes.js';
import usuarioPermisoRoutes from './routes/usuarioPermisoRoutes.js';
import historialContrasenaRoutes from './routes/historialContrasenaRoutes.js';
import intentoLoginRoutes from './routes/intentoLoginRoutes.js';
import sesionViewRoutes from './routes/sesionViewRoutes.js';
import parametrosRoutes from './routes/parametrosRoutes.js';
import tipoCompAlternadorRoutes from './routes/tipoCompAlternadorRoutes.js';
import categoriaRoutes from './routes/categoriaRoutes.js';
import ccostoRoutes from './routes/ccostoRoutes.js';
import insumoRoutes from './routes/insumoRoutes.js';
import marcaInsumoRoutes from './routes/marcaInsumoRoutes.js';
import consumoInsumoRoutes from './routes/consumoInsumoRoutes.js';
import cargoMaquinaRoutes from './routes/cargoMaquinaRoutes.js';
import herramientaRoutes from './routes/herramientaRoutes.js';
import panolRoutes from './routes/panolRoutes.js';
import herramientaCargoRoutes from './routes/herramientaCargoRoutes.js';
import entregaCargoRoutes from './routes/entregaCargoRoutes.js';
import lubricanteRoutes from './routes/lubricanteRoutes.js';
import consumoLubricanteRoutes from './routes/consumoLubricanteRoutes.js';
import eppTipoRoutes from './routes/eppTipoRoutes.js';
import eppClaseRoutes from './routes/eppClaseRoutes.js';
import eppCategoriaRoutes from './routes/eppCategoriaRoutes.js';
import eppElementoRoutes from './routes/eppElementoRoutes.js';
import eppEntregaRoutes from './routes/eppEntregaRoutes.js';
import repuestoDanadoRoutes from './routes/repuestoDanadoRoutes.js';
import marcaMaquinaRoutes from './routes/marcaMaquinaRoutes.js';
import proveedorRoutes from './routes/proveedorRoutes.js';
import recepcionRepuestoRoutes from './routes/recepcionRepuestoRoutes.js';
import estadoReparacionRoutes from './routes/estadoReparacionRoutes.js';
import semaforoEntregaRoutes from './routes/semaforoEntregaRoutes.js';
import entregaRepuestoRoutes from './routes/entregaRepuestoRoutes.js';
import recepcionReparadoRoutes from './routes/recepcionReparadoRoutes.js';
import expedienteRepuestoRoutes from './routes/expedienteRepuestoRoutes.js';
import marcaNeumaticoRoutes from './routes/marcaNeumaticoRoutes.js';
import neumaticoRoutes from './routes/neumaticoRoutes.js';
import estadoNeumaticoRoutes from './routes/estadoNeumaticoRoutes.js';
import historialNeumaticoRoutes from './routes/historialNeumaticoRoutes.js';
import patronRotacionRoutes from './routes/patronRotacionRoutes.js';
import tallaRoutes from './routes/tallaRoutes.js';
import prendaRoutes from './routes/prendaRoutes.js';
import llantaRoutes from './routes/llantaRoutes.js';
import posicionNeumaticoRoutes from './routes/posicionNeumaticoRoutes.js';
import tipoDanoNeumaticoRoutes from './routes/tipoDanoNeumaticoRoutes.js';
import tipoDanoLlantaRoutes from './routes/tipoDanoLlantaRoutes.js';
import trazabilidadNeumaticoRoutes from './routes/trazabilidadNeumaticoRoutes.js';
import reportesNeumaticoRoutes from './routes/reportesNeumaticoRoutes.js';
import profundidadNeumaticoRoutes from './routes/profundidadNeumaticoRoutes.js';
import presionNeumaticoRoutes from './routes/presionNeumaticoRoutes.js';
import medicionProfundidadRoutes from './routes/medicionProfundidadRoutes.js';
import medicionPresionRoutes from './routes/medicionPresionRoutes.js';
import reportesRepuestoDanadoRoutes from './routes/reportesRepuestoDanadoRoutes.js';
import unidadRepuestoRoutes from './routes/unidadRepuestoRoutes.js';
import movimientoRepuestoRoutes from './routes/movimientoRepuestoRoutes.js';
import existenciaRepuestoRoutes from './routes/existenciaRepuestoRoutes.js';
import codigoEtiquetaRoutes from './routes/codigoEtiquetaRoutes.js';
import proveedorPedidoRoutes from './routes/proveedorPedidoRoutes.js';
import pedidoRoutes from './routes/pedidoRoutes.js';
import pedidoBotRoutes from './routes/pedidoBotRoutes.js';
import vehiculoRoutes from './routes/vehiculoRoutes.js';
import bitacoraViajeRoutes from './routes/bitacoraViajeRoutes.js';

console.log('🔄 Servidor iniciando - Cargando rutas...');

dotenv.config();
validateProductionSecrets();

const app = express();
const PORT = process.env.PORT || 3001;

// Render / reverse proxy: confiar en 1 hop para IP real (rate-limit, req.ip).
// Sin esto → ERR_ERL_UNEXPECTED_X_FORWARDED_FOR en producción.
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

function normalizeOrigin(url: string): string {
  return url.trim().replace(/\/$/, '');
}

const corsOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.CORS_ORIGINS?.split(',') ?? []),
  ...(process.env.NODE_ENV !== 'production' ? ['http://localhost:5173', 'http://127.0.0.1:5173'] : []),
]
  .filter((v): v is string => Boolean(v && v.trim()))
  .map(normalizeOrigin);

const uniqueCorsOrigins = [...new Set(corsOrigins)];

/** Orígenes de la app Capacitor (WebView Android/iOS). */
const CAPACITOR_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
  'https://cl.mantec.erp',
  'http://cl.mantec.erp',
]);

/** Frontends Render (*.onrender.com) + app móvil Capacitor. */
function isAllowedCorsOrigin(origin: string): boolean {
  const normalized = normalizeOrigin(origin);
  if (uniqueCorsOrigins.includes(normalized)) return true;
  if (CAPACITOR_ORIGINS.has(normalized)) return true;
  if (process.env.NODE_ENV === 'production' && /^https:\/\/[\w-]+\.onrender\.com$/i.test(normalized)) {
    return true;
  }
  return uniqueCorsOrigins.length === 0;
}

if (process.env.NODE_ENV === 'production') {
  console.log('🌐 CORS orígenes permitidos:', uniqueCorsOrigins.length ? uniqueCorsOrigins.join(', ') : '(todos)');
  console.log('🌐 CORS extra: cualquier https://*.onrender.com');
}

// Middleware MANTEC
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (isAllowedCorsOrigin(origin)) {
        callback(null, origin);
        return;
      }
      console.warn('CORS rechazado:', origin);
      callback(null, false);
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition'],
  })
);
app.use(express.json({ limit: '1mb' }));

// Protección global: JWT + permisos por ruta API
app.use(apiPermissionGuard);

// Raíz: orientación (Render abre esta URL al hacer clic en el servicio)
app.get('/', (_req, res) => {
  res.json({
    success: true,
    sistema: 'MANTEC ERP API',
    mensaje: 'Backend operativo. Las rutas de la API usan el prefijo /api/',
    health: '/api/mantec/health',
    login: 'POST /api/auth/login',
    documentacion: 'Despliega el frontend (React) por separado y configura VITE_API_URL con esta URL.',
  });
});

// MANTEC Health check (incluye estado de PostgreSQL)
app.get('/api/mantec/health', async (_req, res) => {
  let database: 'conectada' | 'error' = 'error';
  try {
    await pool.query('SELECT 1');
    database = 'conectada';
  } catch {
    database = 'error';
  }
  res.json({
    status: database === 'conectada' ? 'OPERATIVO' : 'DEGRADADO',
    database,
    sistema: 'MANTEC ERP',
    version: '1.0.0',
    modulo: 'Gestión de Alternadores',
    timestamp: new Date().toISOString(),
  });
});

// Ruta de información del sistema
app.get('/api/mantec/info', (req, res) => {
  res.json({
    nombre: 'MANTEC ERP',
    descripcion: 'Sistema Integral de Gestión de Mantención',
    desarrollador: 'Su Empresa',
    contacto: 'soporte@mantec-erp.com',
    version: '1.0.0'
  });
});

// Rutas de la API
app.use('/api/marcas', marcasRoutes);
app.use('/api/alternadores', alternadoresRoutes);
app.use('/api/estados', estadoAlternadorRoutes);
app.use('/api/maquinas', maquinaRoutes);
app.use('/api/tecnicos', tecnicoRoutes);
app.use('/api/cargos', cargoRoutes);
app.use('/api/ordenes-trabajo', ordenTrabajoRoutes);
// Rutas de Inventario
app.use('/api/bodegas', bodegaRoutes);
app.use('/api/tipos-transaccion', tipoTransaccionRoutes);
app.use('/api/existencias', existenciaRoutes);
app.use('/api/transacciones', transaccionRoutes);
app.use('/api/trabajadores', trabajadorRoutes);
app.use('/api/empresas', empresaRoutes);
app.use('/api/productos-aseo', productosAseoRoutes);
app.use('/api/asignaciones-productos-aseo', asignacionProductosAseoRoutes);
app.use('/api/prod-aseo-ccosto', prodAseoCcostoRoutes);
app.use('/api/asignaciones-productos-aseo-ccosto', asignacionProductosAseoCcostoRoutes);
app.use('/api/asignaciones-prendas', asignacionPrendasRoutes);
app.use('/api/responsables-entrega', responsableEntregaRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuarioRoutes);
app.use('/api/sesiones', sesionRoutes);
app.use('/api/niveles-usuario', nivelUsuarioRoutes);
app.use('/api/permisos', permisoRoutes);
app.use('/api/nivel-permisos', nivelPermisoRoutes);
app.use('/api/usuario-permisos', usuarioPermisoRoutes);
app.use('/api/historial-contrasenas', historialContrasenaRoutes);
app.use('/api/intentos-login', intentoLoginRoutes);
app.use('/api/sesiones-view', sesionViewRoutes);
app.use('/api/parametros', parametrosRoutes);
app.use('/api/tipos-comp-alternador', tipoCompAlternadorRoutes);
app.use('/api/categorias', categoriaRoutes);
app.use('/api/ccostos', ccostoRoutes);
app.use('/api/insumos', insumoRoutes);
app.use('/api/marcas-insumo', marcaInsumoRoutes);
app.use('/api/consumo-insumos', consumoInsumoRoutes);
app.use('/api/cargo-maquinas', cargoMaquinaRoutes);
app.use('/api/herramientas', herramientaRoutes);
app.use('/api/panol', panolRoutes);
app.use('/api/herramientas-cargo', herramientaCargoRoutes);
app.use('/api/entregas-cargo', entregaCargoRoutes);
app.use('/api/lubricantes', lubricanteRoutes);
app.use('/api/consumos-lubricante', consumoLubricanteRoutes);
app.use('/api/epp-clases', eppClaseRoutes);
app.use('/api/epp-tipos', eppTipoRoutes);
app.use('/api/epp-categorias', eppCategoriaRoutes);
app.use('/api/epp-elementos', eppElementoRoutes);
app.use('/api/epp-entregas', eppEntregaRoutes);
app.use('/api/repuestos-danados', repuestoDanadoRoutes);
app.use('/api/marcas-maquina', marcaMaquinaRoutes);
app.use('/api/proveedores', proveedorRoutes);
app.use('/api/recepciones-repuestos', recepcionRepuestoRoutes);
app.use('/api/estados-reparacion', estadoReparacionRoutes);
app.use('/api/semaforo-entrega', semaforoEntregaRoutes);
app.use('/api/entregas-repuestos', entregaRepuestoRoutes);
app.use('/api/recepciones-reparado', recepcionReparadoRoutes);
app.use('/api/expedientes-repuesto', expedienteRepuestoRoutes);
app.use('/api/marcas-neumatico', marcaNeumaticoRoutes);
app.use('/api/neumaticos', neumaticoRoutes);
app.use('/api/estados-neumatico', estadoNeumaticoRoutes);
app.use('/api/historial-neumatico', historialNeumaticoRoutes);
app.use('/api/patrones-rotacion', patronRotacionRoutes);
app.use('/api/tallas', tallaRoutes);
app.use('/api/prendas', prendaRoutes);
app.use('/api/llantas', llantaRoutes);
app.use('/api/posiciones-neumatico', posicionNeumaticoRoutes);
app.use('/api/tipos-dano-neumatico', tipoDanoNeumaticoRoutes);
app.use('/api/tipos-dano-llanta', tipoDanoLlantaRoutes);
app.use('/api/trazabilidad-neumatico', trazabilidadNeumaticoRoutes);
app.use('/api/reportes-neumatico', reportesNeumaticoRoutes);
app.use('/api/profundidad-neumaticos', profundidadNeumaticoRoutes);
app.use('/api/presion-neumaticos', presionNeumaticoRoutes);
app.use('/api/mediciones-profundidad', medicionProfundidadRoutes);
app.use('/api/mediciones-presion', medicionPresionRoutes);
app.use('/api/reportes-repuestos-danados', reportesRepuestoDanadoRoutes);
app.use('/api/unidades-repuesto', unidadRepuestoRoutes);
app.use('/api/movimientos-repuesto', movimientoRepuestoRoutes);
app.use('/api/existencias-repuesto', existenciaRepuestoRoutes);
app.use('/api/codigos-etiqueta', codigoEtiquetaRoutes);
app.use('/api/proveedores-pedido', proveedorPedidoRoutes);
app.use('/api/pedidos', pedidoRoutes);
app.use('/api/bot/pedidos', pedidoBotRoutes);
app.use('/api/vehiculos', vehiculoRoutes);
app.use('/api/bitacoras-viaje', bitacoraViajeRoutes);

console.log('✅ Todas las rutas cargadas');

app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Ruta no encontrada' });
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Error no controlado:', err);
  res.status(500).json({
    success: false,
    error: 'Error interno del servidor',
    ...(process.env.NODE_ENV !== 'production' && { details: err.message }),
  });
});

// Iniciar servidor
const startServer = async () => {
  // Verificar conexión a la base de datos
  const dbConnected = await testConnection();
  
  if (!dbConnected) {
    console.warn('⚠️  ADVERTENCIA: El servidor se iniciará sin conexión a la base de datos');
    console.warn('⚠️  Las funcionalidades que requieren base de datos no estarán disponibles');
    console.warn('⚠️  Verifica tu archivo .env y que PostgreSQL esté corriendo');
  }

  app.listen(PORT, () => {
    console.log(`
🛠️  ==================================
🛠️  MANTEC ERP - SISTEMA ACTIVADO
🛠️  ==================================
🛠️  Módulo: Gestión de Alternadores
🛠️  Puerto: ${PORT}
🛠️  URL: http://localhost:${PORT}
🛠️  Health: http://localhost:${PORT}/api/mantec/health
🛠️  API Marcas: http://localhost:${PORT}/api/marcas
🛠️  API Alternadores: http://localhost:${PORT}/api/alternadores
🛠️  API Estados: http://localhost:${PORT}/api/estados
🛠️  API Máquinas: http://localhost:${PORT}/api/maquinas
🛠️  API Técnicos: http://localhost:${PORT}/api/tecnicos
🛠️  API Cargos: http://localhost:${PORT}/api/cargos
🛠️  API Órdenes Trabajo: http://localhost:${PORT}/api/ordenes-trabajo
🛠️  DB Status: ${dbConnected ? '✅ Conectado' : '❌ Desconectado'}
🛠️  ==================================
    `);
  });
};

startServer();
