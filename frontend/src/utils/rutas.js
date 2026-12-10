// Conserva los enlaces guardados antes de renombrar las áreas visibles.
export const RUTAS_ANTERIORES = [
    ['/alpha/articulos', '/inventario/articulos'],
    ['/alpha/categorias', '/inventario/categorias'],
    ['/alpha/inventario-fisico', '/inventario/conteos'],
    ['/alpha/recepciones-compra', '/inventario/recepciones-compra'],
    ['/alpha/entregas-tecnicos', '/inventario/entregas-tecnicos'],
    ['/alpha/proveedores', '/compras/proveedores'],
    ['/alpha/facturas-por-pagar', '/compras/facturas-por-pagar'],
    ['/alpha/clientes', '/clientes'],
    ['/beta/resumen', '/resumen'],
    ['/beta/facturas-clientes', '/facturas-clientes'],
    ['/beta/presupuestos', '/presupuestos'],
    ['/beta/obras', '/obras'],
    ['/beta/tecnicos', '/tecnicos'],
    ['/beta/categorias-servicio', '/servicios/categorias'],
    ['/beta/tareas-servicio', '/servicios/tareas'],
    ['/gamma', '/terreno'],
];

export function rutaActual(ruta) {
    const equivalencia = RUTAS_ANTERIORES.find(([anterior]) => ruta === anterior || ['/', '?', '#'].some(separador => ruta.startsWith(anterior + separador)));
    return equivalencia ? equivalencia[1] + ruta.slice(equivalencia[0].length) : ruta;
}
