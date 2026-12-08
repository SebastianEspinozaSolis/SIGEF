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


// El saldo descargado ya descuenta consumos del servidor: resta solo el avance local adicional.
export function misMateriales(snapshot, operaciones = []) {
    const clave = h => `${h.id_detalle_presupuesto}:${h.numero_unidad ?? 1}`;
    const servidor = new Map((snapshot.hojas || []).map(h => [clave(h),h]));
    const ultimas = new Map();
    for (const op of operaciones) {
        if (op.tipo === 'HOJA' && !['rechazada','sustituida'].includes(op.estado)) ultimas.set(clave(op.datos),op);
    }
    const adicionales = new Map();
    const miles = n => Math.round(Number(n || 0)*1000);
    for (const [id,op] of ultimas) {
        const previa = servidor.get(id);
        if (previa?.id_operacion_offline && previa.id_operacion_offline === op.id_operacion_offline) continue;
        for (const m of op.datos.materiales || []) {
            const antes = (previa?.materiales || []).find(x => Number(x.id_movimiento_asignacion)===Number(m.id_movimiento_asignacion));
            const asignacion = Number(m.id_movimiento_asignacion);
            adicionales.set(asignacion,(adicionales.get(asignacion) || 0)+Math.max(0,miles(m.cantidad)-miles(antes?.cantidad)));
        }
    }
    const articulos = new Map();
    for (const a of snapshot.asignaciones || []) {
        const cantidad = Math.max(0,miles(a.cantidad_disponible)-(adicionales.get(Number(a.id_movimiento_asignacion)) || 0));
        if (!cantidad) continue;
        const id = Number(a.id_articulo);
        const actual = articulos.get(id) || {id_articulo:id,codigo_interno:a.codigo_interno,nombre:a.nombre,unidad_medida:a.unidad_medida,miles:0};
        actual.miles += cantidad;
        articulos.set(id,actual);
    }
    return [...articulos.values()].map(({miles,...a}) => ({...a,cantidad:miles/1000})).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
}
