import { cantidadVisible } from '../utils/movimientos';
/*
 * Resumen del trabajo de una obra: reúne sus hojas, estados, horas y materiales registrados.
 * Distingue cada unidad contratada. Se comparte entre el ERP y terreno para mostrar el mismo avance.
 */

// Compartido por el cierre de terreno y la consulta de obra del ERP.
export default function ResumenTrabajo({ hojas = [], fechaCierre }) {
    const minutos=valor=>Math.round(Number(valor || 0)*60);
    const tiempo=valor=>`${Math.floor(valor/60)} h ${valor%60} min`;
    const total=hojas.reduce((s,h)=>s+minutos(h.horas_trabajadas),0);
    return <section aria-label="Resumen del trabajo">
        <h2>Resumen del trabajo</h2>
        <p>Hojas completadas: {hojas.filter(h=>h.estado==='Completada').length} de {hojas.length}</p>
        <p><strong>Tiempo total registrado: {tiempo(total)}</strong></p>
        {fechaCierre && <p>Finalización: {new Date(fechaCierre).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</p>}
        {hojas.map(h=><article key={`${h.id_detalle_presupuesto}:${h.numero_unidad ?? 1}`}>
            <h3>{h.descripcion}{h.numero_unidad!=null?` · Unidad ${h.numero_unidad} de ${h.cantidad_contratada || 1}`:''}</h3>
            <p>{h.estado} · {tiempo(minutos(h.horas_trabajadas))}</p>
            {h.materiales?.length ? <><p>Materiales utilizados:</p><ul>{h.materiales.map((m,i)=><li key={m.id_articulo ?? m.id_movimiento_asignacion ?? i}>
                {m.nombre} — {cantidadVisible(m.cantidad)} {m.unidad_medida}
            </li>)}</ul></> : <p>Sin consumo de materiales registrado.</p>}
        </article>)}
        {!hojas.length && <p>No hay tareas registradas para esta obra.</p>}
    </section>;
}
