import { cantidadVisible } from '../../utils/movimientos';
/*
 * Seguimiento de una obra en el ERP: reúne sus datos, hojas de servicio, avance y acciones disponibles.
 * Permite revisar el trabajo antes del cierre autorizado. Las hojas se distinguen por tarea y unidad; el backend controla los cambios de estado.
 */

import { pesos } from '../../utils/importes';
import '../alpha/alpha.css';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import ResumenTrabajo from '../../components/ResumenTrabajo';
import ConformidadObra from '../../components/ConformidadObra';
import ResultadoComercialObra from '../../components/ResultadoComercialObra';
import {useAuth} from '../../context/AuthContext';
import {ROLES} from '../../roles';

export default function DetalleObra() {
    const { id } = useParams();
    const {usuario}=useAuth();
    const gestionaObra=[ROLES.ADMIN,ROLES.SUPERVISOR].includes(usuario.rol);
    const { datos, error, cargando, recargar } = useRegistro(`/api/obras/${id}`);
    const [fallo, setFallo] = useState(null);
    const [guardando, setGuardando] = useState(false);
    async function cambiarEstado(estado) {
        if (estado === 'Cancelada' && !window.confirm('¿Cancelar esta obra? Esta acción no revierte los materiales ya entregados y no permite reabrirla.')) return;
        if (estado === 'Finalizada' && !window.confirm('¿Finalizar esta obra? El servidor comprobará las tareas, horas, materiales y firma de conformidad. No podrá reabrirse.')) return;
        setGuardando(true);
        setFallo(null);
        try {
            await api(`/api/obras/${id}/estado`, { method: 'PATCH', body: { estado } });
            recargar();
        } catch (errorOperacion) {
            setFallo(errorOperacion);
        }
        finally {
            setGuardando(false);
        }
    }
    if (cargando) return <p role="status">Cargando obra…</p>;
    if (error) return <ErrorCarga error={error} noEncontrado="Obra no encontrada" volver={gestionaObra?"/obras":"/resumen"} reintentar={recargar} />;
    if (!datos) return null;
    return <section className="alpha alpha-obra">
        <p><Link className="boton" to={gestionaObra?"/obras":"/resumen"}><i className="bi bi-arrow-left" aria-hidden="true" /> {gestionaObra?"Volver a obras":"Volver al Resumen"}</Link></p>
        <header className="encabezado-pagina"><div><p className="alpha-obra-referencia">Obra #{id}</p><h1>{datos.nombre_obra}</h1></div>
            <span className="alpha-obra-estado">{datos.estado}</span>
        </header>
        <dl className="presupuesto-datos">
            <div><dt>Cliente</dt><dd>{datos.razon_social}<p>{datos.rut_cliente}</p></dd></div>
            <div><dt>Presupuesto</dt><dd><Link className="boton" to={`/presupuestos/${datos.id_presupuesto}`}>Presupuesto #{datos.id_presupuesto}</Link><p>{pesos(datos.monto_total)} CLP</p></dd></div>
            <div><dt>Servicio</dt><dd>{datos.nombre_servicio}</dd></div>
            <div><dt>Técnico responsable</dt><dd>{datos.tecnico}</dd></div>
            <div><dt>Fecha de creación</dt><dd>{new Date(datos.fecha_creacion).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}</dd></div>
            <div><dt>Materiales</dt><dd>{datos.sin_materiales ? 'No requiere materiales' : 'Con materiales'}</dd></div>
            {datos.fecha_cierre && <div><dt>Fecha de cierre</dt><dd>{new Date(datos.fecha_cierre).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</dd></div>}
        </dl>
        {datos.estado==='Finalizada' && [ROLES.ADMIN,ROLES.ADMINISTRACION].includes(usuario.rol) && <nav aria-label="Facturación de la obra"><Link className="boton" to={datos.id_factura_cliente?`/facturas-clientes/${datos.id_factura_cliente}`:`/facturas-clientes/nuevo?obra=${id}`}><i className="bi bi-receipt" aria-hidden="true" /> {datos.id_factura_cliente?'Ver factura de cliente':'Crear factura de cliente'}</Link></nav>}
        {datos.estado==='En proceso' && datos.tareas_completadas && <p role="status"><strong>{datos.conformidad_recibida ? 'Lista para revisión y finalización.' : 'Tareas completadas. Esperando conformidad del cliente.'}</strong> {datos.conformidad_recibida ? 'Firma recibida.' : 'El técnico debe firmar y sincronizar el cierre antes de finalizar la obra.'}</p>}
        {gestionaObra && ['En proceso', 'Suspendida'].includes(datos.estado) && <section className="alpha-obra-gestion" aria-label="Gestión de la obra">
            <div className="alpha-acciones-ficha"><Link className="boton" to={`/obras/${id}/editar`}><i className="bi bi-pencil" aria-hidden="true" /> Editar obra</Link>
            <button disabled={guardando} onClick={() => cambiarEstado(datos.estado === 'En proceso' ? 'Suspendida' : 'En proceso')}>{datos.estado === 'En proceso' ? 'Suspender' : 'Reanudar'}</button>{' '}
            {datos.estado === 'En proceso' && <button className="boton-principal" disabled={guardando || !datos.tareas_completadas || !datos.conformidad_recibida} onClick={() => cambiarEstado('Finalizada')}>Finalizar obra</button>}
            <button className="alpha-obra-cancelar" disabled={guardando} onClick={() => cambiarEstado('Cancelada')}>Cancelar obra</button>
            </div>
            {datos.estado === 'En proceso' && <details><summary>Requisitos para finalizar</summary><p>Las tareas deben estar completas, con sus horas registradas y la firma de conformidad del cliente recibida. Deben estar registrados los materiales utilizados, o confirmarse que no se usaron materiales. El servidor comprueba los respaldos antes del cierre.</p></details>}
        </section>}
        {fallo && <p role="alert">{fallo.message}</p>}
        {['En proceso', 'Suspendida'].includes(datos.estado) && <div className="alpha-obra-actualizar"><button type="button" disabled={guardando} onClick={recargar}><i className="bi bi-arrow-clockwise" aria-hidden="true" /> Actualizar avance</button></div>}
        <ResumenTrabajo hojas={datos.hojas} fechaCierre={datos.fecha_cierre} />
        {gestionaObra && datos.estado === 'Finalizada' && <ConformidadObra key={id} id={id} />}
        {datos.id_factura_cliente && [ROLES.ADMIN,ROLES.ADMINISTRACION].includes(usuario.rol) && <ResultadoComercialObra id={id} />}
        <h2>Materiales entregados</h2>
        <p className="alpha-obra-referencia">Egresos asociados a la obra, descontando sus reversas.</p>
        <div className="alpha-tabla"><table><thead><tr><th>Artículo</th><th>Cantidad neta</th><th>Costo unitario neto (CLP)</th><th>Costo neto (CLP)</th></tr></thead>
            <tbody>{datos.materiales.map(material => <tr key={material.id_movimiento}><td><strong>{material.nombre}</strong><p>Movimiento #{material.id_movimiento}</p></td><td>{cantidadVisible(material.cantidad_neta)} {({UN:'unidades',M:'metros',M2:'metros cuadrados',M3:'metros cúbicos',KG:'kilogramos',L:'litros'})[material.unidad_medida] || material.unidad_medida}</td><td>{pesos(material.costo_unitario)}</td><td>{pesos(material.costo_neto)}</td></tr>)}</tbody></table></div>
        {!datos.materiales.length && <p>No hay egresos registrados para esta obra.</p>}
        <section className="alpha-panel-totales"><dl className="alpha-totales"><div><dt>Costo neto de materiales entregados</dt><dd>{pesos(datos.costo_materiales)} CLP</dd></div></dl></section>
    </section>;
}
