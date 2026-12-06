import { Link } from 'react-router-dom';
import useListado from '../../hooks/useListado';
import Paginacion from '../../components/Paginacion';
import '../alpha/alpha.css';

// La cantidad de obras orienta la asignación; no estima horas ni dificultad de los trabajos.
export default function Tecnicos() {
    const { datos, error, cargando, recargar, q, buscar, pagina, setPagina } = useListado('/api/obras/tecnicos');
    return <section className="alpha alpha-tecnicos">
        <header className="encabezado-pagina"><div><h1>Técnicos</h1>
            <p>Consulta las obras a cargo de cada técnico activo antes de asignar nuevos trabajos.</p>
        </div></header>
        <label>Buscar técnico<input type="search" maxLength={150} value={q} onChange={e => buscar(e.target.value)} /></label>
        {cargando && <p role="status">Cargando técnicos…</p>}
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {datos && <><div className="alpha-tabla"><table>
            <thead><tr><th>Técnico</th><th>Obras asignadas</th><th>Acciones</th></tr></thead>
            <tbody>{datos.registros.map(t => <tr key={t.id_usuario}>
                <td><strong>{t.nombres} {t.apellidos}</strong></td>
                <td><div className="alpha-tecnico-carga"><span><strong>{t.obras_en_proceso}</strong> en proceso</span>
                    <span><strong>{t.obras_suspendidas}</strong> suspendidas</span></div></td>
                <td><div className="alpha-acciones-ficha"><Link className="boton" to={`/beta/obras?${new URLSearchParams({ id_tecnico: t.id_usuario, tecnico: `${t.nombres} ${t.apellidos}` })}`}><i className="bi bi-building" aria-hidden="true" /> Ver obras</Link></div></td>
            </tr>)}</tbody>
        </table></div>
        {!datos.total && <p>{q ? 'No hay técnicos que coincidan con la búsqueda.' : 'No hay técnicos activos.'}</p>}
        <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} /></>}
        <p className="alpha-tecnicos-nota">Las cantidades indican obras asignadas, no horas ni dificultad del trabajo.</p>
    </section>;
}
