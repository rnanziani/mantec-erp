import React, { useEffect, useState } from 'react';
import { useUserPermissions } from '../hooks/useUserPermissions';
import './Sidebar.css';
import { apiUrl } from '../lib/apiClient';

const MOBILE_MQ = '(max-width: 768px)';

function isMobileViewport(): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(MOBILE_MQ).matches;
}

interface MenuItem {
    id: string;
    label: string;
    icon: string;
    path?: string;
    permissionRequired?: string | string[];
    children?: MenuItem[];
    /** Título de grupo (Operación / Mantenedores); no navega */
    isSection?: boolean;
}

interface SidebarProps {
    onNavigate: (path: string) => void;
    currentView: string;
}

const Sidebar: React.FC<SidebarProps> = ({ onNavigate, currentView }) => {
    const [expandedMenus, setExpandedMenus] = useState<Set<string>>(new Set([]));
    // En teléfono empieza cerrado (overlay); en escritorio abierto
    const [isCollapsed, setIsCollapsed] = useState(() => isMobileViewport());
    const [isMobile, setIsMobile] = useState(() => isMobileViewport());

    useEffect(() => {
        const mq = window.matchMedia(MOBILE_MQ);
        const sync = () => {
            const mobile = mq.matches;
            setIsMobile(mobile);
            if (mobile) setIsCollapsed(true);
        };
        sync();
        mq.addEventListener('change', sync);
        return () => mq.removeEventListener('change', sync);
    }, []);

    // Obtener permisos del usuario
    const { hasPermission } = useUserPermissions(true);

    // Mapeo de permisos a menús (permissionRequired puede ser string o array)
    const allMenuItems: MenuItem[] = [
        {
            id: 'dashboard',
            label: 'Inicio',
            icon: '🏠',
            path: 'dashboard',
            permissionRequired: 'MENU_DASHBOARD'
        },
        {
            id: 'permisos',
            label: 'Nivel de Acceso',
            icon: '🔐',
            permissionRequired: 'MENU_NIVEL_ACCESO',
            children: [
                { id: 'usuarios', label: 'Usuarios', icon: '👥', path: 'usuarios', permissionRequired: 'MENU_NIVEL_ACCESO_USUARIOS' },
                { id: 'permisos', label: 'Catálogo de Permisos', icon: '🔐', path: 'permisos', permissionRequired: 'MENU_NIVEL_ACCESO_PERMISOS' },
                { id: 'niveles-usuario', label: 'Nivel de Acceso (Roles)', icon: '👤', path: 'niveles-usuario', permissionRequired: 'MENU_NIVEL_ACCESO_NIVELES' },
                { id: 'nivel-permisos', label: 'Asignación Niveles', icon: '🔗', path: 'nivel-permisos', permissionRequired: 'MENU_NIVEL_ACCESO_ASIGNACION' },
                { id: 'usuario-permisos', label: 'Permisos Directos', icon: '👤', path: 'usuario-permisos', permissionRequired: 'MENU_NIVEL_ACCESO_PERMISOS_DIRECTOS' },
                { id: 'historial-contrasenas', label: 'Historial Contraseñas', icon: '🔒', path: 'historial-contrasenas', permissionRequired: 'MENU_NIVEL_ACCESO_HISTORIAL' },
                { id: 'intentos-login', label: 'Intentos de Login', icon: '🔐', path: 'intentos-login', permissionRequired: 'MENU_NIVEL_ACCESO_INTENTOS' },
                { id: 'sesiones', label: 'Sesiones', icon: '🔑', path: 'sesiones', permissionRequired: 'MENU_NIVEL_ACCESO_SESIONES' },
                { id: 'parametros', label: 'Parámetros del Sistema', icon: '⚙️', path: 'parametros', permissionRequired: 'MENU_NIVEL_ACCESO_PARAMETROS' }
            ]
        },
        {
            id: 'panol',
            label: 'Pañol',
            icon: '🧰',
            permissionRequired: 'MENU_PANOL',
            children: [
                { id: 'herramientas', label: 'Herramientas', icon: '🔧', path: 'herramientas', permissionRequired: 'MENU_PANOL_HERRAMIENTAS' },
                { id: 'movimientos-panol', label: 'Movimientos', icon: '📋', path: 'movimientos-panol', permissionRequired: 'MENU_PANOL_MOVIMIENTOS' }
            ]
        },
        {
            id: 'operaciones',
            label: 'Operaciones',
            icon: '⚙️',
            permissionRequired: 'MENU_OPERACIONES',
            children: [
                { id: 'ordenes-trabajo', label: 'Órdenes de Trabajo', icon: '🔧', path: 'ordenes-trabajo', permissionRequired: 'MENU_OPERACIONES_ORDENES_TRABAJO' },
                { id: 'asignacion-productos-aseo', label: 'Asignación Productos Aseo', icon: '📋', path: 'asignacion-productos-aseo', permissionRequired: 'MENU_OPERACIONES_ASIGNACION_ASEO' },
                { id: 'asignacion-productos-aseo-ccosto', label: 'Aseo por Centro de Costo', icon: '🏢', path: 'asignacion-productos-aseo-ccosto', permissionRequired: 'MENU_OPERACIONES_ASIGNACION_ASEO_CCOSTO' },
                { id: 'centros-aseo', label: 'Centros de aseo', icon: '🏷️', path: 'centros-aseo', permissionRequired: 'MENU_OPERACIONES_ASIGNACION_ASEO_CCOSTO' },
                { id: 'asignacion-prendas', label: 'Asignación de Prendas', icon: '👔', path: 'asignacion-prendas', permissionRequired: 'MENU_OPERACIONES_ASIGNACION_PRENDAS' },
                { id: 'cargo-maquina', label: 'Cargo Máquina', icon: '🚛', path: 'cargo-maquina', permissionRequired: 'MENU_OPERACIONES_CARGO_MAQUINA' }
            ]
        },
        {
            id: 'insumos-menu',
            label: 'Insumos',
            icon: '📦',
            permissionRequired: 'MENU_INSUMOS',
            children: [
                { id: 'consumo-insumos', label: 'Asignación de insumos', icon: '📋', path: 'consumo-insumos', permissionRequired: 'MENU_INSUMOS_ASIGNACION' },
                { id: 'insumos', label: 'Insumos', icon: '🧾', path: 'insumos', permissionRequired: 'MENU_INSUMOS_CATALOGO' },
                { id: 'marcas-insumo', label: 'Marca de insumo', icon: '🏭', path: 'marcas-insumo', permissionRequired: 'MENU_INSUMOS_MARCAS' },
            ]
        },
        {
            id: 'pedidos-menu',
            label: 'Pedidos',
            icon: '🛒',
            permissionRequired: 'MENU_PEDIDOS',
            children: [
                { id: 'pedidos', label: 'Gestión de pedidos', icon: '📋', path: 'pedidos', permissionRequired: 'MENU_PEDIDOS_GESTION' },
                { id: 'proveedores-pedido', label: 'Proveedores', icon: '🏭', path: 'proveedores-pedido', permissionRequired: 'MENU_PEDIDOS_PROVEEDORES' },
                { id: 'consulta-pedido-proveedor', label: 'Consulta proveedor', icon: '📊', path: 'consulta-pedido-proveedor', permissionRequired: 'MENU_PEDIDOS_GESTION' },
                { id: 'verificador-pedidos', label: 'Verificador', icon: '✅', path: 'verificador-pedidos', permissionRequired: 'MENU_PEDIDOS_VERIFICADOR' },
            ]
        },
        {
            id: 'etiquetas',
            label: 'Etiquetas',
            icon: '🏷️',
            path: 'etiquetas',
            permissionRequired: 'MENU_OPERACIONES_ETIQUETAS'
        },
        {
            id: 'credenciales',
            label: 'Credenciales',
            icon: '🪪',
            path: 'credenciales',
            permissionRequired: 'MENU_CREDENCIALES'
        },
        {
            id: 'inventario',
            label: 'Gestion Alternadores',
            icon: '📦',
            permissionRequired: 'MENU_GESTION_ALTERNADORES',
            children: [
                { id: 'alternadores', label: 'Alternadores', icon: '⚡', path: 'lista-alternadores', permissionRequired: 'MENU_GESTION_ALTERNADORES_ALTERNADORES' },
                { id: 'transacciones', label: 'Movimientos', icon: '📝', path: 'transacciones', permissionRequired: 'MENU_GESTION_ALTERNADORES_MOVIMIENTOS' },
                { id: 'existencias', label: 'Stock Actual', icon: '📊', path: 'existencias', permissionRequired: 'MENU_GESTION_ALTERNADORES_STOCK' },
                { id: 'marcas-alternador', label: 'Marca Alternadores', icon: '🏷️', path: 'alternadores', permissionRequired: 'MENU_GESTION_ALTERNADORES_MARCAS' },
                { id: 'estados', label: 'Estado Alternador', icon: '📊', path: 'estados', permissionRequired: 'MENU_GESTION_ALTERNADORES_ESTADO' },
                { id: 'bodegas', label: 'Bodegas', icon: '🏢', path: 'bodegas', permissionRequired: 'MENU_GESTION_ALTERNADORES_BODEGAS' },
                { id: 'tipos-transaccion', label: 'Tipos de Transacción', icon: '🔄', path: 'tipos-transaccion', permissionRequired: 'MENU_GESTION_ALTERNADORES_TIPOS_TRANSACCION' },
            ]
        },
        {
            id: 'repuestos-danados-menu',
            label: 'Repuestos Dañados',
            icon: '🔩',
            permissionRequired: 'MENU_REPUESTOS_DANADOS',
            children: [
                { id: 'rd-sec-operacion', label: 'Operación', icon: '', isSection: true },
                { id: 'expedientes-repuesto', label: 'Tablero expediente', icon: '📋', path: 'expedientes-repuesto', permissionRequired: 'MENU_REPUESTOS_DANADOS_EXPEDIENTE' },
                { id: 'reportes-expediente-repuesto', label: 'Reportes / garantía', icon: '📈', path: 'reportes-expediente-repuesto', permissionRequired: 'MENU_REPUESTOS_DANADOS_EXPEDIENTE_REPORTES' },
                { id: 'rd-sec-mantenedores', label: 'Mantenedores', icon: '', isSection: true },
                { id: 'repuestos-danados', label: 'Tipos (catálogo)', icon: '📦', path: 'repuestos-danados', permissionRequired: 'MENU_REPUESTOS_DANADOS_CATALOGO' },
                { id: 'marcas-maquina', label: 'Marcas de máquina', icon: '🏷️', path: 'marcas-maquina', permissionRequired: 'MENU_REPUESTOS_DANADOS_MARCA_MAQUINA' },
                { id: 'proveedores-reparacion', label: 'Proveedores', icon: '🏭', path: 'proveedores-reparacion', permissionRequired: 'MENU_REPUESTOS_DANADOS_PROVEEDOR' },
            ]
        },
        {
            id: 'epp',
            label: 'Entrega de EPP / Ropa de Trabajo',
            icon: '🦺',
            permissionRequired: 'MENU_EPP',
            children: [
                { id: 'entregas-epp', label: 'Entregas', icon: '📋', path: 'entregas-epp', permissionRequired: 'MENU_EPP_ENTREGAS' },
                { id: 'clases-epp', label: 'Clases', icon: '📑', path: 'clases-epp', permissionRequired: 'MENU_EPP_CLASES' },
                { id: 'tipos-epp', label: 'Tipos', icon: '📂', path: 'tipos-epp', permissionRequired: 'MENU_EPP_TIPOS' },
                { id: 'categorias-epp', label: 'Categorías', icon: '🏷️', path: 'categorias-epp', permissionRequired: 'MENU_EPP_CATEGORIAS' },
                { id: 'elementos-epp', label: 'Elementos', icon: '🧤', path: 'elementos-epp', permissionRequired: 'MENU_EPP_ELEMENTOS' },
            ]
        },
        {
            id: 'flota-menu',
            label: 'Flota / Vehículos',
            icon: '🚗',
            permissionRequired: 'MENU_FLOTA',
            children: [
                { id: 'bitacoras-viaje', label: 'Bitácora de viajes', icon: '📋', path: 'bitacoras-viaje', permissionRequired: 'MENU_FLOTA_BITACORA' },
                { id: 'vehiculos', label: 'Vehículos', icon: '🚗', path: 'vehiculos', permissionRequired: 'MENU_FLOTA_VEHICULOS' },
                { id: 'verificador-flota', label: 'Verificador', icon: '✅', path: 'verificador-flota', permissionRequired: 'MENU_FLOTA_VERIFICADOR' },
            ]
        },
        {
            id: 'herramientas-cargo-menu',
            label: 'Herramientas a cargo',
            icon: '🛠️',
            permissionRequired: 'MENU_HERRAMIENTAS_CARGO',
            children: [
                { id: 'entregas-cargo', label: 'Entregas / Devoluciones', icon: '📋', path: 'entregas-cargo', permissionRequired: 'MENU_HERRAMIENTAS_CARGO_ENTREGAS' },
                { id: 'herramientas-cargo', label: 'Catálogo', icon: '🔧', path: 'herramientas-cargo', permissionRequired: 'MENU_HERRAMIENTAS_CARGO_CATALOGO' },
                { id: 'inventario-cargo', label: 'Inventario vigente', icon: '📊', path: 'inventario-cargo', permissionRequired: 'MENU_HERRAMIENTAS_CARGO_INVENTARIO' },
            ]
        },
        {
            id: 'neumaticos',
            label: 'Neumáticos',
            icon: '🛞',
            permissionRequired: 'MENU_NEUMATICOS',
            children: [
                { id: 'nt-sec-operacion', label: 'Operación', icon: '', isSection: true },
                { id: 'inspeccion-neumatico', label: 'Inspección', icon: '🩺', path: 'inspeccion-neumatico', permissionRequired: 'MENU_NEUMATICOS_INSPECCION' },
                { id: 'trazabilidad-neumatico', label: 'Trazabilidad', icon: '📝', path: 'trazabilidad-neumatico', permissionRequired: 'MENU_NEUMATICOS_TRAZABILIDAD' },
                { id: 'historial-neumatico', label: 'Historial', icon: '📋', path: 'historial-neumatico', permissionRequired: 'MENU_NEUMATICOS_HISTORIAL' },
                { id: 'duracion-neumatico', label: 'Duración neumáticos', icon: '⏱️', path: 'duracion-neumatico', permissionRequired: 'MENU_NEUMATICOS_DURACION' },
                { id: 'danos-conductor-neumatico', label: 'Daños por conductor', icon: '📉', path: 'danos-conductor-neumatico', permissionRequired: 'MENU_NEUMATICOS_DANOS_CONDUCTOR' },
                { id: 'nt-sec-mantenedores', label: 'Mantenedores', icon: '', isSection: true },
                { id: 'neumaticos', label: 'Cod Trazabilidad', icon: '🛞', path: 'neumaticos', permissionRequired: 'MENU_NEUMATICOS_COD_TRAZABILIDAD' },
                { id: 'marcas-neumatico', label: 'Marcas', icon: '🏷️', path: 'marcas-neumatico', permissionRequired: 'MENU_NEUMATICOS_MARCAS' },
                { id: 'estados-neumatico', label: 'Estados', icon: '📊', path: 'estados-neumatico', permissionRequired: 'MENU_NEUMATICOS_ESTADOS' },
                { id: 'posiciones-neumatico', label: 'Posiciones', icon: '📍', path: 'posiciones-neumatico', permissionRequired: 'MENU_NEUMATICOS_POSICIONES' },
                { id: 'patrones-rotacion', label: 'Patrones de Rotación', icon: '🔄', path: 'patrones-rotacion', permissionRequired: 'MENU_NEUMATICOS_PATRONES_ROTACION' },
                { id: 'llantas', label: 'Tipo Llanta', icon: '⭕', path: 'llantas', permissionRequired: 'MENU_NEUMATICOS_TIPO_LLANTA' },
                { id: 'dano-neumatico', label: 'Daño neumático', icon: '⚠️', path: 'dano-neumatico', permissionRequired: 'MENU_NEUMATICOS_DANO_NEUMATICO' },
                { id: 'dano-llanta', label: 'Daño llanta', icon: '🔧', path: 'dano-llanta', permissionRequired: 'MENU_NEUMATICOS_DANO_LLANTA' },
                { id: 'profundidad-neumatico', label: 'Profundidad', icon: '📏', path: 'profundidad-neumatico', permissionRequired: 'MENU_NEUMATICOS_PROFUNDIDAD' },
                { id: 'presion-neumatico', label: 'Presión', icon: '⏲️', path: 'presion-neumatico', permissionRequired: 'MENU_NEUMATICOS_PRESION' },
            ]
        },
        {
            id: 'lubricantes-menu',
            label: 'Lubricantes',
            icon: '🛢️',
            permissionRequired: 'MENU_LUBRICANTES',
            children: [
                { id: 'consumos-lubricante', label: 'Consumos', icon: '📋', path: 'consumos-lubricante', permissionRequired: 'MENU_LUBRICANTES_CONSUMO' },
                { id: 'lubricantes', label: 'Catálogo', icon: '📦', path: 'lubricantes', permissionRequired: 'MENU_LUBRICANTES_CATALOGO' },
            ]
        },
        {
            id: 'maestros',
            label: 'Mantenedores',
            icon: '📋',
            permissionRequired: 'MENU_MANTENEDORES',
            children: [
                { id: 'cargos', label: 'Cargos', icon: '👔', path: 'cargos', permissionRequired: 'MENU_MANTENEDORES_CARGOS' },
                { id: 'tecnicos', label: 'Técnicos', icon: '👷', path: 'tecnicos', permissionRequired: 'MENU_MANTENEDORES_TECNICOS' },
                { id: 'trabajadores', label: 'Trabajadores', icon: '👥', path: 'trabajadores', permissionRequired: 'MENU_MANTENEDORES_TRABAJADORES' },
                { id: 'empresas', label: 'Empresas', icon: '🏢', path: 'empresas', permissionRequired: 'MENU_MANTENEDORES_EMPRESAS' },
                { id: 'productos-aseo', label: 'Productos de Aseo', icon: '🧼', path: 'productos-aseo', permissionRequired: 'MENU_MANTENEDORES_PRODUCTOS_ASEO' },
                { id: 'maquinas', label: 'Máquinas', icon: '🔧', path: 'maquinas', permissionRequired: 'MENU_MANTENEDORES_MAQUINAS' },
                { id: 'responsables-entrega', label: 'Responsables de Entrega', icon: '📋', path: 'responsables-entrega', permissionRequired: 'MENU_MANTENEDORES_RESPONSABLES_ENTREGA' },
                { id: 'tipos-comp-alternador', label: 'Tipos Componente', icon: '⚙️', path: 'tipos-comp-alternador', permissionRequired: 'MENU_MANTENEDORES_TIPOS_COMP' },
                { id: 'categorias', label: 'Categorías', icon: '🗂️', path: 'categorias', permissionRequired: 'MENU_MANTENEDORES_CATEGORIAS' },
                { id: 'tallas', label: 'Tallas', icon: '📏', path: 'tallas', permissionRequired: 'MENU_MANTENEDORES_TALLAS' },
                { id: 'prendas', label: 'Prendas', icon: '👕', path: 'prendas', permissionRequired: 'MENU_MANTENEDORES_PRENDAS' },
                { id: 'ccostos', label: 'Centros de Costo', icon: '🏷️', path: 'ccostos', permissionRequired: 'MENU_MANTENEDORES_CCOSTOS' },
            ]
        },
        {
            id: 'reportes',
            label: 'Reportes',
            icon: '📈',
            path: 'reportes',
            permissionRequired: 'MENU_REPORTES'
        }
    ];

    /** Quita títulos de grupo si no quedó ningún ítem navegable debajo. */
    const pruneSectionHeaders = (items: MenuItem[]): MenuItem[] =>
        items.filter((item, index) => {
            if (!item.isSection) return true;
            for (let i = index + 1; i < items.length; i += 1) {
                if (items[i].isSection) return false;
                return true;
            }
            return false;
        });

    // Función para verificar si un menú debe mostrarse
    const shouldShowMenuItem = (item: MenuItem): boolean => {
        if (item.isSection) {
            return true;
        }
        // Si no tiene permiso requerido, mostrarlo (compatibilidad hacia atrás)
        if (!item.permissionRequired) {
            return true;
        }

        // Si es un array, verificar si tiene alguno de los permisos
        if (Array.isArray(item.permissionRequired)) {
            return item.permissionRequired.some(perm => hasPermission(perm));
        }

        // Si es string, verificar el permiso
        return hasPermission(item.permissionRequired);
    };

    // Filtrar menús según permisos
    const filterMenuItems = (items: MenuItem[]): MenuItem[] => {
        return items
            .filter(shouldShowMenuItem)
            .map(item => {
                // Si tiene hijos, filtrarlos también
                if (item.children) {
                    const filteredChildren = pruneSectionHeaders(
                        filterMenuItems(item.children as MenuItem[])
                    );
                    // Si después de filtrar quedan hijos, mostrar el menú padre
                    if (filteredChildren.length > 0) {
                        return {
                            ...item,
                            children: filteredChildren
                        };
                    }
                    // Si no quedan hijos, no mostrar el menú padre
                    return null;
                }
                return item;
            })
            .filter((item): item is MenuItem => item !== null);
    };

    const menuItems = filterMenuItems(allMenuItems);

    const toggleMenu = (menuId: string) => {
        const newExpanded = new Set(expandedMenus);
        if (newExpanded.has(menuId)) {
            newExpanded.delete(menuId);
        } else {
            newExpanded.add(menuId);
        }
        setExpandedMenus(newExpanded);
    };

    const handleNavigate = (path: string) => {
        window.location.hash = path;
        onNavigate(path);
        if (isMobileViewport()) setIsCollapsed(true);
    };

    return (
        <>
        {isMobile && !isCollapsed && (
            <button
                type="button"
                className="sidebar-backdrop"
                aria-label="Cerrar menú"
                onClick={() => setIsCollapsed(true)}
            />
        )}
        {isMobile && isCollapsed && (
            <button
                type="button"
                className="sidebar-mobile-open"
                aria-label="Abrir menú"
                onClick={() => setIsCollapsed(false)}
            >
                ☰
            </button>
        )}
        <div className={`sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobile ? 'sidebar-mobile' : ''}`}>
            <div className="sidebar-header">
                <div className="sidebar-logo">
                    <span className="logo-icon">🛠️</span>
                    {!isCollapsed && <span className="logo-text">MANTEC ERP</span>}
                </div>
                <button
                    type="button"
                    className="sidebar-toggle"
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    title={isCollapsed ? 'Expandir' : 'Colapsar'}
                    aria-expanded={!isCollapsed}
                >
                    {isCollapsed ? '☰' : '✕'}
                </button>
            </div>

            {!isCollapsed && (
                <div className="sidebar-user">
                    <span className="user-icon">👤</span>
                    <span className="user-name">
                        {(() => {
                            const userStr = localStorage.getItem('user');
                            if (userStr) {
                                try {
                                    const user = JSON.parse(userStr);
                                    return user.nombre_completo || user.username || 'Usuario';
                                } catch {
                                    return 'Usuario';
                                }
                            }
                            return 'Usuario';
                        })()}
                    </span>
                </div>
            )}

            <div className="sidebar-search">
                {!isCollapsed && (
                    <input
                        type="text"
                        placeholder="Buscar..."
                        className="sidebar-search-input"
                    />
                )}
            </div>

            <nav className="sidebar-nav">
                {menuItems.map((item) => (
                    <div key={item.id} className="sidebar-menu-item">
                        {item.children ? (
                            <>
                                <button
                                    className={`sidebar-link ${expandedMenus.has(item.id) ? 'expanded' : ''}`}
                                    onClick={() => toggleMenu(item.id)}
                                >
                                    <span className="sidebar-icon">{item.icon}</span>
                                    {!isCollapsed && (
                                        <>
                                            <span className="sidebar-label">{item.label}</span>
                                            <span className="sidebar-arrow">
                                                {expandedMenus.has(item.id) ? '▼' : '▶'}
                                            </span>
                                        </>
                                    )}
                                </button>
                                {expandedMenus.has(item.id) && !isCollapsed && (
                                    <div className="sidebar-submenu">
                                        {item.children.map((child) =>
                                            child.isSection ? (
                                                <div key={child.id} className="sidebar-section-label" role="presentation">
                                                    {child.label}
                                                </div>
                                            ) : (
                                            <button
                                                key={child.id}
                                                className={`sidebar-sublink ${currentView === child.path ? 'active' : ''}`}
                                                onClick={() => child.path && handleNavigate(child.path)}
                                            >
                                                <span className="sidebar-icon">{child.icon}</span>
                                                <span className="sidebar-label">{child.label}</span>
                                            </button>
                                            )
                                        )}
                                    </div>
                                )}
                            </>
                        ) : (
                            <button
                                className={`sidebar-link ${currentView === item.path ? 'active' : ''}`}
                                onClick={() => item.path && handleNavigate(item.path)}
                            >
                                <span className="sidebar-icon">{item.icon}</span>
                                {!isCollapsed && <span className="sidebar-label">{item.label}</span>}
                            </button>
                        )}
                    </div>
                ))}
            </nav>

            <div className="sidebar-footer">
                <button
                    className="sidebar-item"
                    onClick={() => handleNavigate('change-password')}
                    style={{
                        width: '100%',
                        padding: '10px',
                        marginTop: '10px',
                        background: '#2563eb',
                        color: 'white',
                        border: 'none',
                        borderRadius: '5px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        justifyContent: isCollapsed ? 'center' : 'flex-start'
                    }}
                    title="Cambiar contraseña"
                >
                    <span>🔑</span>
                    {!isCollapsed && <span>Cambiar contraseña</span>}
                </button>
                <button
                    className="sidebar-item"
                    onClick={async () => {
                        const token = localStorage.getItem('token');
                        if (token) {
                            try {
                                await fetch(apiUrl('/auth/logout'), {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${token}`
                                    }
                                });
                            } catch (error) {
                                console.error('Error al cerrar sesión:', error);
                            }
                        }
                        localStorage.removeItem('token');
                        localStorage.removeItem('user');
                        window.location.hash = 'login';
                        window.location.reload();
                    }}
                    style={{
                        width: '100%',
                        padding: '10px',
                        marginTop: '10px',
                        background: '#DC2626',
                        color: 'white',
                        border: 'none',
                        borderRadius: '5px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        justifyContent: isCollapsed ? 'center' : 'flex-start'
                    }}
                    title="Cerrar Sesión"
                >
                    <span>🚪</span>
                    {!isCollapsed && <span>Cerrar Sesión</span>}
                </button>
            </div>
        </div>
        </>
    );
};

export default Sidebar;
