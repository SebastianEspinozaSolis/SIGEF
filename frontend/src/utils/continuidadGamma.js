// Los limites consideran operaciones pendientes reales, no tarjetas agrupadas.
const DIA = 24 * 60 * 60 * 1000;
export function estadoCola(operaciones, ahora = Date.now()) {
    const pendientes = operaciones.filter(o => o.estado === 'pendiente');
    const fechas = pendientes.map(o => Date.parse(o.creado_en)).filter(Number.isFinite);
    const antiguedad = fechas.length ? Math.max(0, ahora - Math.min(...fechas)) : 0;
    return {
        pendientes: pendientes.length,
        dias: Math.floor(antiguedad / DIA),
        aviso: pendientes.length >= 80 || antiguedad >= 6 * DIA,
        bloqueado: pendientes.length >= 100 || antiguedad >= 7 * DIA,
    };
}

// La cuota corresponde al sitio completo y es una estimacion del navegador.
export async function consultarEspacio(almacenamiento = globalThis.navigator?.storage) {
    const [estimacion, persistencia] = await Promise.allSettled([
        almacenamiento?.estimate?.(), almacenamiento?.persisted?.(),
    ]);
    const { usage, quota } = estimacion.status === 'fulfilled' ? estimacion.value || {} : {};
    const persistente = persistencia.status === 'fulfilled' && typeof persistencia.value === 'boolean' ? persistencia.value : null;
    const disponible = Number.isFinite(usage) && Number.isFinite(quota) && quota > 0;
    return { disponible, ...(disponible ? { usado: usage, capacidad: quota } : {}), persistente,
        puedeSolicitar: typeof almacenamiento?.persist === 'function' };
}

export async function solicitarPersistencia(almacenamiento = globalThis.navigator?.storage) {
    return almacenamiento?.persist ? almacenamiento.persist() : null;
}
