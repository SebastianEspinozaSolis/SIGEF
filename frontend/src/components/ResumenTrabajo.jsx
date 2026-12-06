import { nombreUnidad } from '../utils/movimientos';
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
        <dl className="resumen-trabajo-indicadores">
            <div><dt>Completadas</dt><dd>{completadas} de {hojas.length}</dd></div>
            <div><dt>En curso</dt><dd>{enCurso}</dd></div>
            <div><dt>Sin iniciar</dt><dd>{hojas.length - completadas - enCurso}</dd></div>
            <div><dt>Tiempo total</dt><dd>{tiempo(total)}</dd></div>
        </dl>
        {(ultima || fechaCierre) && <dl className="resumen-trabajo-fechas">
            {ultima && <div><dt>Último avance del técnico</dt><dd>{fecha(ultima)}</dd></div>}
            {fechaCierre && <div><dt>Obra finalizada</dt><dd>{fecha(fechaCierre)}</dd></div>}
        </dl>}
        {hojas.map(h => <details className="resumen-trabajo-tarea" key={`${h.id_detalle_presupuesto}:${h.numero_unidad ?? 1}`}>
            <summary><span className="resumen-trabajo-nombre">{h.descripcion}{h.numero_unidad != null ? ` · Unidad ${h.numero_unidad} de ${h.cantidad_contratada || 1}` : ''}</span>
                <span className={`resumen-trabajo-estado ${h.estado === 'Completada' ? 'resumen-trabajo-completada' : ''}`}>{h.estado === 'Borrador' ? 'En curso' : h.estado}</span>
                <span>{tiempo(minutos(h.horas_trabajadas))}</span></summary>
            <div className="resumen-trabajo-detalle">
                {h.ultimo_avance_recibido && <dl className="resumen-trabajo-fechas">
                    <div><dt>Avance recibido</dt><dd>{fecha(h.ultimo_avance_recibido)}</dd></div>
                </dl>}
                {h.respuestas?.length > 0 && <><h3>Comprobaciones</h3><ul className="resumen-trabajo-comprobaciones">{h.respuestas.map((r, i) => <li key={i}>
                    <div className="resumen-trabajo-comprobacion"><span>{r.pregunta}</span>
                        <strong className={`resumen-trabajo-estado ${r.estado === 'Completado' ? 'resumen-trabajo-completada' : ''}`}>{r.estado}</strong></div>
                    {r.observacion && <p className="resumen-trabajo-observacion">{r.observacion}</p>}
                </li>)}</ul></>}
                <div className="resumen-trabajo-materiales"><h3>Materiales utilizados</h3>
                    {h.materiales?.length ? <ul className="resumen-trabajo-comprobaciones">{h.materiales.map((m, i) => <li className="resumen-trabajo-comprobacion" key={m.id_articulo ?? m.id_movimiento_asignacion ?? i}>
                        <span>{m.nombre}</span><strong>{cantidadVisible(m.cantidad)} {nombreUnidad(m.unidad_medida)}</strong>
                    </li>)}</ul> : <p className="resumen-trabajo-observacion">Sin consumo registrado.</p>}
                </div>
            </div>
        </details>)}
        {!hojas.length && <p>No hay tareas registradas para esta obra.</p>}
    </section>;
}
