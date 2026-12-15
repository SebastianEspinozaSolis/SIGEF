import { nombreUnidad } from '../utils/movimientos';
/* Resumen compartido: distingue avance recibido de estados locales y conserva el detalle por unidad. */
import { cantidadVisible } from '../utils/movimientos';
import './resumenTrabajo.css';

export default function ResumenTrabajo({ hojas = [], fechaCierre }) {
    // Las horas decimales recibidas se convierten a minutos para sumar y presentar el tiempo.
    const minutos = valor => Math.round(Number(valor || 0) * 60);
    const tiempo = valor => `${Math.floor(valor / 60)} h ${valor % 60} min`;
    const fecha = valor => new Date(valor).toLocaleString('es-CL', { timeZone: 'America/Santiago' });
    const completadas = hojas.filter(hoja => hoja.estado === 'Completada').length;
    const enCurso = hojas.filter(hoja => hoja.estado === 'Borrador').length;
    const totalMinutos = hojas.reduce((minutosAcumulados, hoja) => minutosAcumulados + minutos(hoja.horas_trabajadas), 0);
    const ultimoAvanceRecibido = hojas.map(hoja => hoja.ultimo_avance_recibido).filter(fechaRecibida => fechaRecibida && Number.isFinite(Date.parse(fechaRecibida)))
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    return <section className="resumen-trabajo" aria-label="Resumen del trabajo">
        <h2>Resumen del trabajo</h2>
        <dl className="resumen-trabajo-indicadores">
            <div><dt>Completadas</dt><dd>{completadas} de {hojas.length}</dd></div>
            <div><dt>En curso</dt><dd>{enCurso}</dd></div>
            <div><dt>Sin iniciar</dt><dd>{hojas.length - completadas - enCurso}</dd></div>
            <div><dt>Tiempo total</dt><dd>{tiempo(totalMinutos)}</dd></div>
        </dl>
        {(ultimoAvanceRecibido || fechaCierre) && <dl className="resumen-trabajo-fechas">
            {ultimoAvanceRecibido && <div><dt>Último avance del técnico</dt><dd>{fecha(ultimoAvanceRecibido)}</dd></div>}
            {fechaCierre && <div><dt>Obra finalizada</dt><dd>{fecha(fechaCierre)}</dd></div>}
        </dl>}
        {hojas.map(hoja => <details className="resumen-trabajo-tarea" key={`${hoja.id_detalle_presupuesto}:${hoja.numero_unidad ?? 1}`}>
            <summary><span className="resumen-trabajo-nombre">{hoja.descripcion}{hoja.numero_unidad != null ? ` · Unidad ${hoja.numero_unidad} de ${hoja.cantidad_contratada || 1}` : ''}</span>
                <span className={`resumen-trabajo-estado ${hoja.estado === 'Completada' ? 'resumen-trabajo-completada' : ''}`}>{hoja.estado === 'Borrador' ? 'En curso' : hoja.estado}</span>
                <span>{tiempo(minutos(hoja.horas_trabajadas))}</span></summary>
            <div className="resumen-trabajo-detalle">
                {hoja.ultimo_avance_recibido && <dl className="resumen-trabajo-fechas">
                    <div><dt>Avance recibido</dt><dd>{fecha(hoja.ultimo_avance_recibido)}</dd></div>
                </dl>}
                {hoja.respuestas?.length > 0 && <><h3>Comprobaciones</h3><ul className="resumen-trabajo-comprobaciones">{hoja.respuestas.map((respuesta, indice) => <li key={indice}>
                    <div className="resumen-trabajo-comprobacion"><span>{respuesta.pregunta}</span>
                        <strong className={`resumen-trabajo-estado ${respuesta.estado === 'Completado' ? 'resumen-trabajo-completada' : ''}`}>{respuesta.estado}</strong></div>
                    {respuesta.observacion && <p className="resumen-trabajo-observacion">{respuesta.observacion}</p>}
                </li>)}</ul></>}
                <div className="resumen-trabajo-materiales"><h3>Materiales utilizados</h3>
                    {hoja.materiales?.length ? <ul className="resumen-trabajo-comprobaciones">{hoja.materiales.map((material, indice) => <li className="resumen-trabajo-comprobacion" key={material.id_articulo ?? material.id_movimiento_asignacion ?? indice}>
                        <span>{material.nombre}</span><strong>{cantidadVisible(material.cantidad)} {nombreUnidad(material.unidad_medida)}</strong>
                    </li>)}</ul> : <p className="resumen-trabajo-observacion">Sin consumo registrado.</p>}
                </div>
            </div>
        </details>)}
        {!hojas.length && <p>No hay tareas registradas para esta obra.</p>}
    </section>;
}
