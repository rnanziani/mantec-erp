/**
 * Reglas de acceso API alineadas con permisos del menú (Sidebar / App.tsx).
 * Orden: rutas públicas → auth only → prefijos (más específicos primero en el array).
 */

export type ApiAccessKind =
  | 'public'
  | 'auth'
  | 'permission'
  | 'read_auth';

export interface ApiAccessRule {
  kind: ApiAccessKind;
  /** Permiso requerido para escritura o acceso total */
  permission?: string;
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** method + path exactos sin autenticación */
export const PUBLIC_API_ROUTES: Array<{ method: string; path: string }> = [
  { method: 'GET', path: '/api/mantec/health' },
  { method: 'GET', path: '/api/mantec/info' },
  { method: 'POST', path: '/api/auth/login' },
  { method: 'POST', path: '/api/auth/change-password-expired' },
  /** Permite cerrar sesión aunque el JWT ya haya expirado (solo borra por token en BD) */
  { method: 'POST', path: '/api/auth/logout' },
];

/** JWT válido; sin permiso de menú específico */
export const AUTH_ONLY_PREFIXES = [
  '/api/auth/me',
  '/api/auth/permissions',
  '/api/auth/session-status',
  '/api/auth/extend-session',
  '/api/auth/change-password',
  '/api/parametros/valores/actuales',
];

/**
 * Prefijos API → permiso.
 * readAuthOnly: GET/HEAD/OPTIONS solo requieren login; mutaciones exigen permiso.
 */
export const API_PREFIX_RULES: Array<{
  prefix: string;
  permission: string;
  readAuthOnly?: boolean;
}> = [
  // Nivel de acceso
  { prefix: '/api/auth/register', permission: 'MENU_NIVEL_ACCESO_USUARIOS' },
  { prefix: '/api/usuarios', permission: 'MENU_NIVEL_ACCESO_USUARIOS' },
  { prefix: '/api/niveles-usuario', permission: 'MENU_NIVEL_ACCESO_NIVELES' },
  { prefix: '/api/permisos', permission: 'MENU_NIVEL_ACCESO_PERMISOS' },
  { prefix: '/api/nivel-permisos', permission: 'MENU_NIVEL_ACCESO_ASIGNACION' },
  { prefix: '/api/usuario-permisos', permission: 'MENU_NIVEL_ACCESO_PERMISOS_DIRECTOS' },
  { prefix: '/api/historial-contrasenas', permission: 'MENU_NIVEL_ACCESO_HISTORIAL' },
  { prefix: '/api/intentos-login', permission: 'MENU_NIVEL_ACCESO_INTENTOS' },
  { prefix: '/api/sesiones-view', permission: 'MENU_NIVEL_ACCESO_SESIONES' },
  { prefix: '/api/sesiones', permission: 'MENU_NIVEL_ACCESO_SESIONES' },
  { prefix: '/api/parametros', permission: 'MENU_NIVEL_ACCESO_PARAMETROS' },

  // Operaciones
  { prefix: '/api/ordenes-trabajo', permission: 'MENU_OPERACIONES_ORDENES_TRABAJO' },
  { prefix: '/api/asignaciones-productos-aseo', permission: 'MENU_OPERACIONES_ASIGNACION_ASEO' },
  { prefix: '/api/asignaciones-productos-aseo-ccosto', permission: 'MENU_OPERACIONES_ASIGNACION_ASEO_CCOSTO' },
  { prefix: '/api/prod-aseo-ccosto', permission: 'MENU_OPERACIONES_ASIGNACION_ASEO_CCOSTO', readAuthOnly: true },
  { prefix: '/api/asignaciones-prendas', permission: 'MENU_OPERACIONES_ASIGNACION_PRENDAS' },
  { prefix: '/api/cargo-maquinas', permission: 'MENU_OPERACIONES_CARGO_MAQUINA' },
  { prefix: '/api/codigos-etiqueta', permission: 'MENU_OPERACIONES_ETIQUETAS', readAuthOnly: true },
  { prefix: '/api/proveedores-pedido', permission: 'MENU_PEDIDOS_PROVEEDORES', readAuthOnly: true },
  { prefix: '/api/pedidos/verificador', permission: 'MENU_PEDIDOS_VERIFICADOR' },
  { prefix: '/api/pedidos', permission: 'MENU_PEDIDOS_GESTION' },

  // Flota / vehículos
  { prefix: '/api/vehiculos', permission: 'MENU_FLOTA_VEHICULOS', readAuthOnly: true },
  { prefix: '/api/bitacoras-viaje/verificador', permission: 'MENU_FLOTA_VERIFICADOR' },
  { prefix: '/api/bitacoras-viaje', permission: 'MENU_FLOTA_BITACORA' },

  // Pañol
  { prefix: '/api/herramientas', permission: 'MENU_PANOL_HERRAMIENTAS', readAuthOnly: true },
  { prefix: '/api/panol', permission: 'MENU_PANOL_MOVIMIENTOS' },

  // Herramientas a cargo
  { prefix: '/api/herramientas-cargo', permission: 'MENU_HERRAMIENTAS_CARGO_CATALOGO', readAuthOnly: true },
  { prefix: '/api/entregas-cargo', permission: 'MENU_HERRAMIENTAS_CARGO_ENTREGAS', readAuthOnly: true },

  // Control de lubricantes
  { prefix: '/api/lubricantes', permission: 'MENU_LUBRICANTES_CATALOGO', readAuthOnly: true },
  { prefix: '/api/consumos-lubricante', permission: 'MENU_LUBRICANTES_CONSUMO' },

  // Insumos
  { prefix: '/api/consumo-insumos', permission: 'MENU_INSUMOS_ASIGNACION' },
  { prefix: '/api/insumos', permission: 'MENU_INSUMOS_CATALOGO', readAuthOnly: true },
  { prefix: '/api/marcas-insumo', permission: 'MENU_INSUMOS_MARCAS', readAuthOnly: true },

  // Entrega de EPP / Ropa de Trabajo (catálogos con lectura autenticada para lookups)
  { prefix: '/api/epp-clases', permission: 'MENU_EPP_CLASES', readAuthOnly: true },
  { prefix: '/api/epp-tipos', permission: 'MENU_EPP_TIPOS', readAuthOnly: true },
  { prefix: '/api/epp-categorias', permission: 'MENU_EPP_CATEGORIAS', readAuthOnly: true },
  { prefix: '/api/epp-elementos', permission: 'MENU_EPP_ELEMENTOS', readAuthOnly: true },
  { prefix: '/api/epp-entregas', permission: 'MENU_EPP_ENTREGAS' },

  // Recepción de repuestos dañados
  { prefix: '/api/repuestos-danados', permission: 'MENU_REPUESTOS_DANADOS_CATALOGO', readAuthOnly: true },
  { prefix: '/api/marcas-maquina', permission: 'MENU_REPUESTOS_DANADOS_MARCA_MAQUINA', readAuthOnly: true },
  { prefix: '/api/proveedores', permission: 'MENU_REPUESTOS_DANADOS_PROVEEDOR', readAuthOnly: true },
  { prefix: '/api/recepciones-repuestos', permission: 'MENU_REPUESTOS_DANADOS_RECEPCION' },
  { prefix: '/api/estados-reparacion', permission: 'MENU_REPUESTOS_DANADOS_ESTADO_REPARACION', readAuthOnly: true },
  { prefix: '/api/semaforo-entrega', permission: 'MENU_REPUESTOS_DANADOS_SEMAFORO', readAuthOnly: true },
  { prefix: '/api/entregas-repuestos', permission: 'MENU_REPUESTOS_DANADOS_ENTREGA' },
  { prefix: '/api/recepciones-reparado', permission: 'MENU_REPUESTOS_DANADOS_RECEPCION_REPARADO' },
  { prefix: '/api/expedientes-repuesto/resumen', permission: 'MENU_REPUESTOS_DANADOS_EXPEDIENTE_REPORTES' },
  { prefix: '/api/expedientes-repuesto/garantias', permission: 'MENU_REPUESTOS_DANADOS_EXPEDIENTE_REPORTES' },
  { prefix: '/api/expedientes-repuesto/auditoria-duplicados', permission: 'MENU_REPUESTOS_DANADOS_EXPEDIENTE_REPORTES' },
  { prefix: '/api/expedientes-repuesto/reporte', permission: 'MENU_REPUESTOS_DANADOS_EXPEDIENTE_REPORTES' },
  { prefix: '/api/expedientes-repuesto', permission: 'MENU_REPUESTOS_DANADOS_EXPEDIENTE' },
  { prefix: '/api/reportes-repuestos-danados', permission: 'MENU_REPUESTOS_DANADOS_REPORTES' },
  { prefix: '/api/unidades-repuesto', permission: 'MENU_REPUESTOS_DANADOS_UNIDAD', readAuthOnly: true },
  { prefix: '/api/movimientos-repuesto', permission: 'MENU_REPUESTOS_DANADOS_MOVIMIENTO' },
  { prefix: '/api/existencias-repuesto', permission: 'MENU_REPUESTOS_DANADOS_STOCK', readAuthOnly: true },

  // Neumáticos (prefijos largos antes que cortos)
  { prefix: '/api/marcas-neumatico', permission: 'MENU_NEUMATICOS_MARCAS', readAuthOnly: true },
  { prefix: '/api/reportes-neumatico/duracion', permission: 'MENU_NEUMATICOS_DURACION' },
  { prefix: '/api/reportes-neumatico/danos-neumatico', permission: 'MENU_NEUMATICOS_DANOS_CONDUCTOR' },
  { prefix: '/api/reportes-neumatico/danos-llanta', permission: 'MENU_NEUMATICOS_DANOS_CONDUCTOR' },
  { prefix: '/api/estados-neumatico', permission: 'MENU_NEUMATICOS_ESTADOS' },
  { prefix: '/api/historial-neumatico', permission: 'MENU_NEUMATICOS_HISTORIAL' },
  { prefix: '/api/patrones-rotacion', permission: 'MENU_NEUMATICOS_PATRONES_ROTACION', readAuthOnly: true },
  { prefix: '/api/neumaticos', permission: 'MENU_NEUMATICOS_COD_TRAZABILIDAD', readAuthOnly: true },
  { prefix: '/api/llantas', permission: 'MENU_NEUMATICOS_TIPO_LLANTA', readAuthOnly: true },
  { prefix: '/api/trazabilidad-neumatico', permission: 'MENU_NEUMATICOS_TRAZABILIDAD' },
  { prefix: '/api/posiciones-neumatico', permission: 'MENU_NEUMATICOS_POSICIONES', readAuthOnly: true },
  { prefix: '/api/tipos-dano-neumatico', permission: 'MENU_NEUMATICOS_DANO_NEUMATICO', readAuthOnly: true },
  { prefix: '/api/tipos-dano-llanta', permission: 'MENU_NEUMATICOS_DANO_LLANTA', readAuthOnly: true },
  { prefix: '/api/profundidad-neumaticos', permission: 'MENU_NEUMATICOS_PROFUNDIDAD' },
  { prefix: '/api/presion-neumaticos', permission: 'MENU_NEUMATICOS_PRESION' },
  { prefix: '/api/mediciones-profundidad', permission: 'MENU_NEUMATICOS_INSPECCION' },
  { prefix: '/api/mediciones-presion', permission: 'MENU_NEUMATICOS_INSPECCION' },

  // Gestión alternadores
  { prefix: '/api/tipos-comp-alternador', permission: 'MENU_MANTENEDORES_TIPOS_COMP', readAuthOnly: true },
  { prefix: '/api/tipos-transaccion', permission: 'MENU_GESTION_ALTERNADORES_TIPOS_TRANSACCION' },
  { prefix: '/api/transacciones', permission: 'MENU_GESTION_ALTERNADORES_MOVIMIENTOS' },
  { prefix: '/api/existencias', permission: 'MENU_GESTION_ALTERNADORES_STOCK' },
  { prefix: '/api/alternadores', permission: 'MENU_GESTION_ALTERNADORES_ALTERNADORES' },
  { prefix: '/api/bodegas', permission: 'MENU_GESTION_ALTERNADORES_BODEGAS' },
  { prefix: '/api/marcas', permission: 'MENU_GESTION_ALTERNADORES_MARCAS', readAuthOnly: true },
  { prefix: '/api/estados', permission: 'MENU_GESTION_ALTERNADORES_ESTADO' },

  // Mantenedores (readAuthOnly en catálogos usados como lookup en operaciones)
  { prefix: '/api/responsables-entrega', permission: 'MENU_MANTENEDORES_RESPONSABLES_ENTREGA', readAuthOnly: true },
  { prefix: '/api/productos-aseo', permission: 'MENU_MANTENEDORES_PRODUCTOS_ASEO', readAuthOnly: true },
  { prefix: '/api/trabajadores', permission: 'MENU_MANTENEDORES_TRABAJADORES', readAuthOnly: true },
  { prefix: '/api/empresas', permission: 'MENU_MANTENEDORES_EMPRESAS', readAuthOnly: true },
  { prefix: '/api/categorias', permission: 'MENU_MANTENEDORES_CATEGORIAS', readAuthOnly: true },
  { prefix: '/api/tecnicos', permission: 'MENU_MANTENEDORES_TECNICOS', readAuthOnly: true },
  { prefix: '/api/cargos', permission: 'MENU_MANTENEDORES_CARGOS', readAuthOnly: true },
  /** Ficha con costos de reparación: también la lectura exige el permiso. */
  { prefix: '/api/maquinas/ficha', permission: 'MENU_MANTENEDORES_MAQUINAS' },
  { prefix: '/api/maquinas', permission: 'MENU_MANTENEDORES_MAQUINAS', readAuthOnly: true },
  { prefix: '/api/ccostos', permission: 'MENU_MANTENEDORES_CCOSTOS', readAuthOnly: true },
  { prefix: '/api/tallas', permission: 'MENU_MANTENEDORES_TALLAS', readAuthOnly: true },
  { prefix: '/api/prendas', permission: 'MENU_MANTENEDORES_PRENDAS', readAuthOnly: true },
];

function normalizePath(path: string): string {
  if (path.length > 1 && path.endsWith('/')) {
    return path.slice(0, -1);
  }
  return path;
}

export function isPublicApiRoute(method: string, path: string): boolean {
  const normalized = normalizePath(path);
  return PUBLIC_API_ROUTES.some(
    (r) => r.method === method.toUpperCase() && r.path === normalized
  );
}

export function isAuthOnlyRoute(path: string): boolean {
  const normalized = normalizePath(path);
  return AUTH_ONLY_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function resolveApiAccessRule(method: string, path: string): ApiAccessRule {
  const normalized = normalizePath(path);
  const upperMethod = method.toUpperCase();

  if (isPublicApiRoute(upperMethod, normalized)) {
    return { kind: 'public' };
  }

  if (isAuthOnlyRoute(normalized)) {
    return { kind: 'auth' };
  }

  const rule = API_PREFIX_RULES.find(
    (r) => normalized === r.prefix || normalized.startsWith(`${r.prefix}/`)
  );

  if (!rule) {
    // Rutas /api/* no mapeadas: exigen autenticación como mínimo
    return { kind: 'auth' };
  }

  if (rule.readAuthOnly && READ_METHODS.has(upperMethod)) {
    return { kind: 'read_auth' };
  }

  return { kind: 'permission', permission: rule.permission };
}
