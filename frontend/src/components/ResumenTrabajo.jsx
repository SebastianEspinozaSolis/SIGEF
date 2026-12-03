/* Resumen compartido: distingue avance recibido de estados locales y conserva el detalle por unidad. */
import { cantidadVisible } from '../utils/movimientos';
import './resumenTrabajo.css';

export default function ResumenTrabajo({ hojas = [], fechaCierre }) {
    const minutos = valor => Math.round(Number(valor || 0) * 60);
    const tiempo = valor => `${Math.floor(valor / 60)} h ${valor % 60} min`;
    const fecha = valor => new Date(valor).toLocaleString('es-CL', { timeZone: 'America/Santiago' });
    const completadas = hojas.filter(h => h.estado === 'Completada').length;
    const enCurso = hojas.filter(h => h.estado === 'Borrador').length;
    const total = hojas.reduce((s, h) => s + minutos(h.horas_trabajadas), 0);
    const ultima = hojas.map(h => h.ultimo_avance_recibido).filter(f => f && Number.isFinite(Date.parse(f)))
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    return <section className="resumen-trabajo" aria-label="Resumen del trabajo">
        <h2>Resumen del trabajo</h2>
        <p className="resumen-trabajo-indicadores"><strong>{completadas} de {hojas.length} completadas</strong>
            <span>{enCurso} en curso</span><span>{hojas.length - completadas - enCurso} sin iniciar</span>
            <strong>Tiempo total: {tiempo(total)}</strong></p>
        {ultima && <p>Último avance recibido del técnico: <strong>{fecha(ultima)}</strong>.</p>}
        {fechaCierre && <p>Finalización: {fecha(fechaCierre)}</p>}
        {hojas.map(h => <details className="resumen-trabajo-tarea" key={`${h.id_detalle_presupuesto}:${h.numero_unidad ?? 1}`}>
            <summary><span className="resumen-trabajo-nombre">{h.descripcion}{h.numero_unidad != null ? ` · Unidad ${h.numero_unidad} de ${h.cantidad_contratada || 1}` : ''}</span>
                <span className={`resumen-trabajo-estado ${h.estado === 'Completada' ? 'resumen-trabajo-completada' : ''}`}>{h.estado === 'Borrador' ? 'En curso' : h.estado}</span>
                <span>{tiempo(minutos(h.horas_trabajadas))}</span></summary>
            <div className="resumen-trabajo-detalle">
                {h.ultimo_avance_recibido && <p>Avance recibido: {fecha(h.ultimo_avance_recibido)}</p>}
                {h.respuestas?.length > 0 && <><h3>Comprobaciones</h3><ul>{h.respuestas.map((r, i) => <li key={i}>
                    {r.pregunta}: <strong>{r.estado}</strong>{r.observacion ? ` — ${r.observacion}` : ''}
                </li>)}</ul></>}
                {h.materiales?.length ? <><h3>Materiales utilizados</h3><ul>{h.materiales.map((m, i) => <li key={m.id_articulo ?? m.id_movimiento_asignacion ?? i}>
                    {m.nombre} — {cantidadVisible(m.cantidad)} {m.unidad_medida}
                </li>)}</ul></> : <p>Sin consumo de materiales registrado.</p>}
            </div>
        </details>)}
        {!hojas.length && <p>No hay tareas registradas para esta obra.</p>}
    </section>;
}
