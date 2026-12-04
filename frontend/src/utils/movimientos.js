/*
 * Nombres de los tipos de movimiento y presentación de sus cantidades.
 * Comparte las etiquetas entre formularios e historial y quita ceros decimales sobrantes sin cambiar la cantidad.
 */

// Nombres compartidos por el formulario y el historial de movimientos.
export const tiposMovimiento = [
    ['INGRESO', 'Ingreso'], ['EGRESO', 'Egreso'], ['MERMA', 'Merma'],
    ['DEVOLUCION_PROVEEDOR', 'Devolución a proveedor'], ['AJUSTE', 'Ajuste'],
    ['USO_INTERNO', 'Uso interno'], ['REVERSA', 'Reversa'],
];

export const nombresMovimiento = Object.fromEntries(tiposMovimiento);

// Solo presentación: no utilizar el resultado en campos numéricos ni solicitudes a la API.
const formatoCantidad = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
export function cantidadVisible(valor) {
    if (valor == null || valor === '') return '—';
    const numero = Number(valor);
    return Number.isFinite(numero) ? formatoCantidad.format(numero) : '—';
}

// Limite orientativo del formulario; el servidor vuelve a validar bajo bloqueo.
export function limiteCantidadMovimiento(tipo, disponible, saldoOriginal) {
    const limites = [];
    if (['EGRESO','MERMA','USO_INTERNO','DEVOLUCION_PROVEEDOR'].includes(tipo) && disponible != null) limites.push(Number(disponible));
    if (['DEVOLUCION_PROVEEDOR','REVERSA'].includes(tipo) && saldoOriginal != null) limites.push(Number(saldoOriginal));
    return limites.length ? Math.max(0,Math.min(...limites)) : null;
}
