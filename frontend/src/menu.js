/*
 * Opciones de navegación del ERP agrupadas por área.
 * El menú lateral usa estas secciones; el Inicio muestra los atajos definidos al final.
 * Solo ocultan accesos: los permisos definitivos los valida RutaProtegida y el backend.
 */

import { ROLES } from './roles';

const { ADMIN, ADMINISTRACION, BODEGA, SUPERVISOR, TECNICO } = ROLES;

export const SECCIONES_MENU = [
    {
        titulo: 'Terreno',
        opciones: [
            { to: '/gamma/', titulo: 'Portal de terreno', descripcion: 'Hojas de tarea, materiales y firmas en obra', icono: 'bi-phone', roles: [TECNICO], terreno: true },
        ],
    },
    {
        titulo: 'Finanzas',
        opciones: [
            { to: '/beta/resumen', titulo: 'Resumen', descripcion: 'Indicadores, gráficos y alertas de gestión', icono: 'bi-bar-chart-line', roles: [ADMIN, ADMINISTRACION] },
            { to: '/alpha/clientes', titulo: 'Clientes', descripcion: 'Fichas y datos de contacto de clientes', icono: 'bi-people', roles: [ADMIN, ADMINISTRACION] },
            { to: '/beta/facturas-clientes', titulo: 'Facturas de clientes', descripcion: 'Emitir facturas y registrar cobros', icono: 'bi-receipt', roles: [ADMIN, ADMINISTRACION] },
            { to: '/alpha/proveedores', titulo: 'Proveedores', descripcion: 'Fichas, documentos y pagos a proveedores', icono: 'bi-truck', roles: [ADMIN, ADMINISTRACION] },
            { to: '/alpha/facturas-por-pagar', titulo: 'Facturas por pagar', descripcion: 'Facturas de proveedores con saldo pendiente', icono: 'bi-cash-coin', roles: [ADMIN, ADMINISTRACION] },
        ],
    },
    {
        titulo: 'Obras',
        opciones: [
            { to: '/beta/presupuestos', titulo: 'Presupuestos', descripcion: 'Preparar y aprobar presupuestos', icono: 'bi-file-earmark-text', roles: [ADMIN, ADMINISTRACION] },
            { to: '/beta/presupuestos', titulo: 'Presupuestos aprobados', descripcion: 'Consultar presupuestos para crear obras', icono: 'bi-file-earmark-check', roles: [SUPERVISOR] },
            { to: '/beta/obras', titulo: 'Obras', descripcion: 'Seguimiento y cierre de obras', icono: 'bi-cone-striped', roles: [ADMIN, SUPERVISOR] },
            { to: '/beta/tecnicos', titulo: 'Técnicos y obras asignadas', descripcion: 'Consultar la carga de trabajo de los técnicos', icono: 'bi-person-workspace', roles: [ADMIN, SUPERVISOR] },
            { to: '/beta/categorias-servicio', titulo: 'Catálogo de servicios y precios', descripcion: 'Categorías y precios sugeridos de las tareas', icono: 'bi-tags', roles: [ADMIN, ADMINISTRACION] },
            { to: '/beta/categorias-servicio', titulo: 'Checklist de tareas', descripcion: 'Mantener las comprobaciones de las tareas', icono: 'bi-list-check', roles: [SUPERVISOR] },
        ],
    },
    {
        titulo: 'Bodega',
        opciones: [
            { to: '/alpha/articulos', titulo: 'Artículos', descripcion: 'Catálogo, existencias y Cardex', icono: 'bi-box-seam', roles: [ADMIN, BODEGA] },
            { to: '/alpha/recepciones-compra', titulo: 'Recepción de compras', descripcion: 'Recibir materiales contra documentos de proveedores', icono: 'bi-box-arrow-in-down', roles: [ADMIN, BODEGA] },
            { to: '/alpha/entregas-tecnicos', titulo: 'Entregas a técnicos', descripcion: 'Materiales entregados y confirmaciones de recepción', icono: 'bi-box-arrow-up-right', roles: [ADMIN, BODEGA] },
            { to: '/alpha/inventario-fisico', titulo: 'Inventario físico', descripcion: 'Crear conteos y consultar diferencias', icono: 'bi-clipboard-check', roles: [ADMIN, BODEGA] },
        ],
    },
    {
        titulo: 'Administración',
        opciones: [
            { to: '/admin/usuarios', titulo: 'Usuarios', descripcion: 'Consultar cuentas, gestionar acceso y anonimizar bajas', icono: 'bi-person-gear', roles: [ADMIN] },
            { to: '/admin/auditoria', titulo: 'Auditoría', descripcion: 'Historial de acciones realizadas en el sistema', icono: 'bi-shield-check', roles: [ADMIN] },
        ],
    },
];

// Devuelve solo las secciones con al menos una opción visible para el rol.
export function menuPorRol(rol) {
    return SECCIONES_MENU
        .map((seccion) => ({ ...seccion, opciones: seccion.opciones.filter((o) => o.roles.includes(rol)) }))
        .filter((seccion) => seccion.opciones.length);
}

// Atajos del Inicio: llevan directo a las tareas más frecuentes de cada rol.
// Son solo accesos; cada ruta mantiene su propio control de permisos.
const NUEVA_FACTURA = { to: '/beta/facturas-clientes/nuevo', titulo: 'Nueva factura de cliente', icono: 'bi-receipt' };
const NUEVO_PRESUPUESTO = { to: '/beta/presupuestos/nuevo', titulo: 'Nuevo presupuesto', icono: 'bi-file-earmark-plus' };
const NUEVA_OBRA = { to: '/beta/obras/nuevo', titulo: 'Nueva obra', icono: 'bi-cone-striped' };
const NUEVO_ARTICULO = { to: '/alpha/articulos/nuevo', titulo: 'Nuevo artículo', icono: 'bi-box-seam' };

export const ACCIONES_RAPIDAS = {
    [ADMIN]: [NUEVA_FACTURA, NUEVO_PRESUPUESTO, NUEVA_OBRA, NUEVO_ARTICULO],
    [ADMINISTRACION]: [
        NUEVA_FACTURA,
        NUEVO_PRESUPUESTO,
        { to: '/alpha/clientes/nuevo', titulo: 'Nuevo cliente', icono: 'bi-person-plus' },
        { to: '/alpha/facturas-por-pagar', titulo: 'Facturas por pagar', icono: 'bi-cash-coin' },
    ],
    [SUPERVISOR]: [NUEVA_OBRA, { to: '/beta/tecnicos', titulo: 'Ver técnicos', icono: 'bi-person-workspace' }, { to: '/beta/obras', titulo: 'Ver obras', icono: 'bi-list-check' }],
    [BODEGA]: [
        { to: '/alpha/recepciones-compra', titulo: 'Recibir compra', icono: 'bi-box-arrow-in-down' },
        { to: '/alpha/inventario-fisico', titulo: 'Conteo de inventario', icono: 'bi-clipboard-check' },
        NUEVO_ARTICULO,
    ],
};
