/*
 * Organización del avance de las hojas de terreno a partir de datos descargados y operaciones locales.
 * Distingue tarea y número de unidad para que el estado, las horas y el checklist de una unidad no se mezclen con otra.
 */

// Una asignación agotada desaparece de disponibles, pero conserva su identidad en la recepción.
export function identidadMaterial(snapshot, id) {
    const coincide = a => String(a.id_movimiento_asignacion ?? a.id_movimiento) === String(id);
    const material = (snapshot.asignaciones || []).find(coincide)
        || (snapshot.recepciones || []).flatMap(r => r.movimientos || []).find(coincide);
    return { nombre: material?.nombre || 'Material registrado', unidad_medida: material?.unidad_medida || '', codigo_interno: material?.codigo_interno || '' };
}

// Una operación pendiente contiene la versión más reciente guardada en este dispositivo.
export function hojaActual(snapshot, operaciones, idDetalle, numeroUnidad=1) {
    const tarea=(snapshot.obras || []).flatMap(o=>o.tareas || []).find(t=>Number(t.id_detalle_presupuesto)===Number(idDetalle));
    const coincide=h=>Number(h.id_detalle_presupuesto)===Number(idDetalle)
        && (h.numero_unidad!=null || Number(tarea?.cantidad)===1)
        && Number(h.numero_unidad ?? 1)===Number(numeroUnidad);
    const servidor=(snapshot.hojas || []).find(coincide);
    const locales=operaciones.filter(o=>o.tipo==='HOJA' && coincide(o.datos) && !['rechazada','sustituida'].includes(o.estado));
    const ultima=[...locales].reverse().find(o=>o.estado==='pendiente' || !servidor);
    return ultima ? {...ultima.datos,id_operacion_offline:ultima.id_operacion_offline} : servidor;
}

// Cada unidad contratada tiene su formulario, sin duplicar tareas del catálogo.
export function unidadesObra(obra) {
    return (obra?.tareas || []).flatMap(t=>Array.from({length:Math.min(100,Math.max(0,Number(t.cantidad) || 0))},(_,i)=>({...t,numero_unidad:i+1})));
}


// Trabajamos en milésimas para sumar cantidades sin acumular errores decimales.
const milesCantidad = cantidad => Math.round(Number(cantidad || 0) * 1000);
const claveHoja = hoja => `${hoja.id_detalle_presupuesto}:${hoja.numero_unidad ?? 1}`;

// Cada hoja reserva solo su última cantidad guardada, menos lo ya incluido en la descarga.
function consumosLocales(snapshot, operaciones) {
    const servidor = new Map((snapshot.hojas || []).map(hoja => [claveHoja(hoja), hoja]));
    const ultimas = new Map();
    for (const operacion of operaciones) {
        if (operacion.tipo === 'HOJA' && !['rechazada', 'sustituida'].includes(operacion.estado)) {
            ultimas.set(claveHoja(operacion.datos), operacion);
        }
    }
    const consumos = [];
    for (const [clave, operacion] of ultimas) {
        const previa = servidor.get(clave);
        if (previa?.id_operacion_offline && previa.id_operacion_offline === operacion.id_operacion_offline) continue;
        const obra = (snapshot.obras || []).find(item => Number(item.id_obra) === Number(operacion.datos.id_obra));
        const tarea = obra?.tareas?.find(item => Number(item.id_detalle_presupuesto) === Number(operacion.datos.id_detalle_presupuesto));
        for (const material of operacion.datos.materiales || []) {
            const antes = previa?.materiales?.find(item => Number(item.id_movimiento_asignacion) === Number(material.id_movimiento_asignacion));
            const cantidad = Math.max(0, milesCantidad(material.cantidad) - milesCantidad(antes?.cantidad));
            if (cantidad) consumos.push({clave_hoja: clave, id_asignacion: Number(material.id_movimiento_asignacion),
                cantidad: cantidad / 1000, obra: obra?.nombre_obra || `Obra ${operacion.datos.id_obra}`,
                tarea: tarea?.descripcion || 'Hoja de servicio', numero_unidad: operacion.datos.numero_unidad ?? 1});
        }
    }
    return consumos;
}

// La cantidad del formulario es acumulada: recupera lo confirmado de esta hoja y reserva las otras.
export function limiteMaterialHoja(snapshot, operaciones, idAsignacion, idDetalle, numeroUnidad = 1) {
    const clave = claveHoja({id_detalle_presupuesto: idDetalle, numero_unidad: numeroUnidad});
    const asignacion = (snapshot.asignaciones || []).find(item => Number(item.id_movimiento_asignacion) === Number(idAsignacion));
    const hoja = (snapshot.hojas || []).find(item => claveHoja(item) === clave);
    const confirmado = hoja?.materiales?.find(item => Number(item.id_movimiento_asignacion) === Number(idAsignacion));
    const otrasHojas = consumosLocales(snapshot, operaciones)
        .filter(item => item.id_asignacion === Number(idAsignacion) && item.clave_hoja !== clave)
        .reduce((total, item) => total + milesCantidad(item.cantidad), 0);
    return (milesCantidad(confirmado?.cantidad) + Math.max(0, milesCantidad(asignacion?.cantidad_disponible) - otrasHojas)) / 1000;
}

export function misMateriales(snapshot, operaciones = []) {
    const consumos = consumosLocales(snapshot, operaciones);
    const articulos = new Map();
    for (const asignacion of snapshot.asignaciones || []) {
        const pendientes = consumos.filter(item => item.id_asignacion === Number(asignacion.id_movimiento_asignacion));
        const reservado = pendientes.reduce((total, item) => total + milesCantidad(item.cantidad), 0);
        const saldo = milesCantidad(asignacion.cantidad_disponible);
        if (!saldo && !reservado) continue;
        const id = Number(asignacion.id_articulo);
        const actual = articulos.get(id) || {id_articulo: id, codigo_interno: asignacion.codigo_interno,
            nombre: asignacion.nombre, unidad_medida: asignacion.unidad_medida,
            saldo: 0, reservado: 0, disponible: 0, consumos_pendientes: []};
        actual.saldo += saldo;
        actual.reservado += reservado;
        actual.disponible += Math.max(0, saldo - reservado);
        actual.consumos_pendientes.push(...pendientes);
        articulos.set(id, actual);
    }
    return [...articulos.values()].map(({saldo, reservado, disponible, ...articulo}) => ({...articulo,
        cantidad: disponible / 1000, cantidad_confirmada: saldo / 1000, cantidad_pendiente: reservado / 1000
    })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
