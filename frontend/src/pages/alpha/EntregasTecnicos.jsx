import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import useListado from '../../hooks/useListado';
import useRegistro from '../../hooks/useRegistro';
import Paginacion from '../../components/Paginacion';
import ErrorCarga from '../../components/ErrorCarga';
import FirmaGuardada from '../../components/FirmaGuardada';
import { cantidadVisible, nombresMovimiento } from '../../utils/movimientos';
import './alpha.css';

const fecha = valor => valor ? new Date(valor).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '—';
const estado = firmada => firmada ? 'Recepción confirmada' : 'Pendiente de firma';
const unidades = { UN: 'Unidades', M: 'Metros', M2: 'Metros cuadrados', M3: 'Metros cúbicos', KG: 'Kilogramos', L: 'Litros' };

function EstadoEntrega({ firmada }) {
    return <span className={`alpha-entrega-estado${firmada ? ' alpha-entrega-confirmada' : ''}`}>
        <i className={`bi ${firmada ? 'bi-check-circle' : 'bi-pen'}`} aria-hidden="true" />{estado(firmada)}
    </span>;
}

export default function EntregasTecnicos() {
    const { id } = useParams();
    return id ? <DetalleEntrega key={id} id={id} /> : <ListadoEntregas />;
}
function ListadoEntregas() {
    const [filtro, setFiltro] = useState('');
    const { datos, error, cargando, recargar, q: busquedaActual, buscar, pagina, setPagina } = useListado(`/api/entregas-tecnicos?estado=${filtro}`);
    return <section className="alpha">
        <Link className="boton" to="/"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver al inicio</Link>
        <header className="encabezado-pagina"><h1>Entregas a técnicos</h1></header>
        <p>Consulta los materiales entregados y su confirmación de recepción.</p>
        <div className="alpha-filtros">
            <label>Buscar técnico, artículo, obra o número de entrega<input type="search" maxLength={150} value={busquedaActual} onChange={evento => buscar(evento.target.value)} /></label>
            <label>Estado<select value={filtro} onChange={evento => {
                setFiltro(evento.target.value);
                setPagina(1);
            }}>
                <option value="">Todos</option><option value="pendiente">Pendiente de firma</option><option value="confirmada">Recepción confirmada</option>
            </select></label>
        </div>
        {cargando && <p role="status">Cargando entregas…</p>}
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {datos && <><p>{datos.total} entregas encontradas</p><div className="alpha-tabla"><table>
            <thead><tr><th scope="col">Entrega</th><th scope="col">Técnico receptor</th><th scope="col">Fecha de entrega</th><th scope="col">Recepción</th><th scope="col">Acciones</th></tr></thead>
            <tbody>{datos.registros.map(recepcion => <tr key={recepcion.id_recepcion}><td>#{recepcion.id_recepcion}</td><td><strong>{recepcion.tecnico}</strong></td><td>{recepcion.fecha_entrega ? new Date(recepcion.fecha_entrega).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' }) : '—'}</td>
                <td><EstadoEntrega firmada={recepcion.firmada} />{recepcion.firmada && <p className="alpha-entrega-fecha">{fecha(recepcion.fecha_firma)}</p>}</td>
                <td><Link className="boton" to={`/inventario/entregas-tecnicos/${recepcion.id_recepcion}`}><i className="bi bi-box-seam" aria-hidden="true" /> Ver entrega</Link></td></tr>)}</tbody>
        </table></div>{!datos.total && <p>No hay entregas para estos filtros.</p>}
        <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} /></>}
    </section>;
}
function DetalleEntrega({ id }) {
    const { datos, error, cargando, recargar } = useRegistro(`/api/entregas-tecnicos/${id}`);
    const [verFirma, setVerFirma] = useState(false);
    const firma = useRegistro(verFirma ? `/api/entregas-tecnicos/${id}/firma` : null);
    return <section className="alpha alpha-entrega">
        {!error && <Link className="boton" to="/inventario/entregas-tecnicos"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a entregas a técnicos</Link>}
        <h1>{error ? 'Entrega no disponible' : `Entrega #${id}`}</h1>
        {cargando && <p role="status">Cargando entrega…</p>}
        {error && <ErrorCarga error={error} noEncontrado="Entrega no encontrada" volver="/inventario/entregas-tecnicos" etiqueta="Volver a entregas a técnicos" reintentar={!error.status || error.status>=500 ? recargar : undefined} />}
        {datos && <>
            <dl className="alpha-campos alpha-entrega-datos">
                <div><dt>Técnico receptor</dt><dd>{datos.tecnico}</dd></div>
                <div><dt>Fecha de entrega</dt><dd>{fecha(datos.fecha_entrega)}</dd></div>
                <div><dt>Recepción</dt><dd><EstadoEntrega firmada={datos.firmada} /></dd></div>
            </dl>
            <section className="alpha-entrega-bloque"><h2>Materiales entregados</h2><p>Entrega original. Las correcciones posteriores se consultan en el Cardex.</p>
            <div className="alpha-tabla"><table><thead><tr><th scope="col">Material</th><th scope="col">Cantidad</th><th scope="col">Obra</th><th scope="col">Movimiento</th></tr></thead>
                <tbody>{datos.materiales.map(material => <tr key={material.id_movimiento}>
                    <td><div className="alpha-recepcion-material"><span className="alpha-recepcion-nombre">{material.nombre}</span><span className="alpha-entrega-fecha">{material.codigo_interno}</span></div></td>
                    <td><strong>{cantidadVisible(material.cantidad)}</strong><p className="alpha-entrega-fecha">{unidades[material.unidad_medida] || material.unidad_medida}</p></td>
                    <td>{material.nombre_obra || 'Sin obra asociada'}</td><td>#{material.id_movimiento}<p className="alpha-entrega-fecha">{nombresMovimiento[material.tipo_movimiento]}</p></td></tr>)}</tbody></table></div>
            {!datos.materiales.length && <p>Sin materiales asociados.</p>}
            </section>
            <section className="alpha-entrega-bloque"><h2>Confirmación de recepción</h2>
            {datos.firmada ? <><p>Confirmada el {fecha(datos.fecha_firma)}.</p><button type="button" aria-expanded={verFirma} aria-controls="firma-entrega" onClick={() => setVerFirma(valorActual => !valorActual)}><i className="bi bi-pen" aria-hidden="true" /> {verFirma ? 'Ocultar firma' : 'Ver firma del técnico'}</button>
                {verFirma && <div id="firma-entrega" aria-label="Firma de recepción del técnico">
                    {firma.cargando && <p role="status">Cargando firma…</p>}
                    {firma.error && <p role="alert">No se pudo cargar la firma. <button onClick={firma.recargar}>Reintentar</button></p>}
                    {firma.datos?.firma && <FirmaGuardada key={firma.datos.firma} texto={firma.datos.firma} descripcion={`Firma de recepción de ${datos.tecnico}`} />}
                    {firma.datos && !firma.datos.firma && <p>Sin firma registrada.</p>}
                </div>}</> : <p>El técnico todavía no ha firmado la recepción de estos materiales.</p>}
            </section>
        </>}
    </section>;
}
