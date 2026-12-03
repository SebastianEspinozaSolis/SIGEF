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

export default function EntregasTecnicos() {
    const { id } = useParams();
    return id ? <DetalleEntrega key={id} id={id} /> : <ListadoEntregas />;
}
function ListadoEntregas() {
    const [filtro, setFiltro] = useState('');
    const { datos, error, cargando, recargar, q, buscar, pagina, setPagina } = useListado(`/api/entregas-tecnicos?estado=${filtro}`);
    return <section className="alpha"><h1>Entregas a técnicos</h1>
        <Link to="/">Menú principal</Link>
        <p>Consulta las entregas de materiales y su confirmación por el técnico. La firma no registra un nuevo movimiento de stock.</p>
        <div className="alpha-filtros">
            <label>Buscar técnico, artículo, obra o número de entrega<input type="search" maxLength={150} value={q} onChange={e => buscar(e.target.value)} /></label>
            <label>Estado<select value={filtro} onChange={e => { setFiltro(e.target.value); setPagina(1); }}>
                <option value="">Todos</option><option value="pendiente">Pendiente de firma</option><option value="confirmada">Recepción confirmada</option>
            </select></label>
        </div>
        {cargando && <p role="status">Cargando entregas…</p>}
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {datos && <><p>{datos.total} entregas encontradas</p><div className="alpha-tabla"><table>
            <thead><tr><th>Entrega</th><th>Técnico receptor</th><th>Fecha de entrega</th><th>Estado</th><th>Confirmación</th><th>Acciones</th></tr></thead>
            <tbody>{datos.registros.map(r => <tr key={r.id_recepcion}><td>#{r.id_recepcion}</td><td>{r.tecnico}</td><td>{fecha(r.fecha_entrega)}</td>
                <td>{estado(r.firmada)}</td><td>{fecha(r.fecha_firma)}</td><td><Link to={`/alpha/entregas-tecnicos/${r.id_recepcion}`}>Ver entrega</Link></td></tr>)}</tbody>
        </table></div>{!datos.total && <p>No hay entregas para estos filtros.</p>}
        <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} /></>}
    </section>;
}
function DetalleEntrega({ id }) {
    const { datos, error, cargando, recargar } = useRegistro(`/api/entregas-tecnicos/${id}`);
    const [verFirma, setVerFirma] = useState(false);
    const firma = useRegistro(verFirma ? `/api/entregas-tecnicos/${id}/firma` : null);
    return <section className="alpha"><h1>Entrega #{id}</h1><Link to="/alpha/entregas-tecnicos">Volver a entregas a técnicos</Link>
        {cargando && <p role="status">Cargando entrega…</p>}
        {error && <ErrorCarga error={error} noEncontrado="Entrega no encontrada" volver="/alpha/entregas-tecnicos" reintentar={recargar} />}
        {datos && <><p>Técnico receptor: <strong>{datos.tecnico}</strong></p><p>{estado(datos.firmada)} · Entrega: {fecha(datos.fecha_entrega)}</p>
            {datos.firmada && <p>Confirmada el {fecha(datos.fecha_firma)}</p>}
            <h2>Materiales entregados</h2><p>Se muestra la entrega original. Las correcciones posteriores se consultan en el Cardex.</p>
            <div className="alpha-tabla"><table><thead><tr><th>Movimiento</th><th>Tipo</th><th>Artículo</th><th>Cantidad</th><th>Unidad</th><th>Obra</th></tr></thead>
                <tbody>{datos.materiales.map(m => <tr key={m.id_movimiento}><td>#{m.id_movimiento}</td><td>{nombresMovimiento[m.tipo_movimiento]}</td><td>{m.codigo_interno} — {m.nombre}</td>
                    <td>{cantidadVisible(m.cantidad)}</td><td>{m.unidad_medida}</td><td>{m.nombre_obra || 'Sin obra asociada'}</td></tr>)}</tbody></table></div>
            {!datos.materiales.length && <p>Sin materiales asociados.</p>}
            {datos.firmada && <><button type="button" aria-expanded={verFirma} onClick={() => setVerFirma(v => !v)}>{verFirma ? 'Ocultar firma' : 'Ver firma'}</button>
                {verFirma && <section aria-label="Firma de recepción del técnico"><h2>Firma de recepción del técnico</h2>
                    {firma.cargando && <p role="status">Cargando firma…</p>}
                    {firma.error && <p role="alert">No se pudo cargar la firma. <button onClick={firma.recargar}>Reintentar</button></p>}
                    {firma.datos?.firma && <FirmaGuardada key={firma.datos.firma} texto={firma.datos.firma} descripcion={`Firma de recepción de ${datos.tecnico}`} />}
                    {firma.datos && !firma.datos.firma && <p>Sin firma registrada.</p>}
                </section>}</>}
        </>}
    </section>;
}
