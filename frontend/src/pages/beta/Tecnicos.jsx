import { Link } from 'react-router-dom';
import useListado from '../../hooks/useListado';
import Paginacion from '../../components/Paginacion';
import '../alpha/alpha.css';

// La cantidad de obras orienta la asignación; no estima horas ni dificultad de los trabajos.
export default function Tecnicos() {
    const { datos, error, cargando, recargar, q, buscar, pagina, setPagina } = useListado('/api/obras/tecnicos');
    return <section className="alpha">
        <h1>Técnicos y obras asignadas</h1>
        <p><Link to="/">Menú principal</Link> · <Link to="/beta/obras">Obras</Link></p>
        <p>Técnicos activos. Las obras en proceso y suspendidas se muestran por separado; las cantidades no representan horas de trabajo.</p>
        <label>Buscar técnico<input type="search" maxLength={150} value={q} onChange={e => buscar(e.target.value)} /></label>
        {cargando && <p role="status">Cargando técnicos…</p>}
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {datos && <><div className="alpha-tabla"><table>
            <thead><tr><th>Técnico</th><th>En proceso</th><th>Suspendidas</th><th>Acciones</th></tr></thead>
            <tbody>{datos.registros.map(t => <tr key={t.id_usuario}>
                <td>{t.nombres} {t.apellidos}</td><td>{t.obras_en_proceso}</td><td>{t.obras_suspendidas}</td>
                <td><Link to={`/beta/obras?${new URLSearchParams({ id_tecnico: t.id_usuario, tecnico: `${t.nombres} ${t.apellidos}` })}`}>Ver obras asignadas</Link></td>
            </tr>)}</tbody>
        </table></div>
        {!datos.total && <p>No hay técnicos para esta búsqueda.</p>}
        <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} /></>}
    </section>;
}
