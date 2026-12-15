import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';
/*
 * Catálogo de tareas de una categoría de servicio, con sus precios netos y estado.
 * Permite buscar, crear o editar tareas; estas sirven como opciones rápidas al preparar un presupuesto.
 */

import '../alpha/alpha.css';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import useListado from '../../hooks/useListado';
import Paginacion from '../../components/Paginacion';
import { pesos } from '../../utils/importes';

export default function TareasServicio() {
    const [parametros] = useSearchParams();
    const categoria = parametros.get('categoria');
    // El catálogo se abre desde una categoría; no consulta todas las tareas.
    if (!categoria) return <Navigate to="/servicios/categorias" replace />;
    return <ListadoTareas key={categoria} categoria={categoria} nombre={parametros.get('nombre')} />;
}

function ListadoTareas({ categoria, nombre }) {
    const navigate = useNavigate();
    const { usuario } = useAuth();
    const comercial = usuario.rol !== ROLES.SUPERVISOR;
    const contexto = `?${new URLSearchParams({categoria,...(nombre ? {nombre} : {})})}`;
    const filtros = new URLSearchParams({ id_categoria_servicio: categoria });
    const [activo, setActivo] = useState('');
    if (activo) filtros.set('activo',activo);
    const { datos, error, cargando, recargar, q: busquedaActual, buscar, pagina, setPagina } = useListado(`/api/tareas-servicio?${filtros}`);
    return <section className="alpha">
        <Link className="boton" to="/servicios/categorias"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a categorías de servicio</Link>
        <header className="encabezado-pagina"><h1>Tareas de servicio{nombre ? `: ${nombre}` : ''}</h1>
            {comercial && <Link to={`/servicios/tareas/nuevo${contexto}`} className="boton-principal"><i className="bi bi-plus-lg" aria-hidden="true" /> Nueva tarea</Link>}
        </header>
        <h2>Registros</h2><div className="alpha-filtros">
            <label>Buscar tarea <input type="search" maxLength={150} value={busquedaActual} onChange={evento => buscar(evento.target.value)} /></label>
            <label>Estado <select value={activo} onChange={evento => {
                setActivo(evento.target.value);
                setPagina(1);
            }}><option value="">Todos</option><option value="true">Activo</option><option value="false">Inactivo</option></select></label>
        </div>
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {cargando && <p role="status">Cargando tareas…</p>}
        {datos && <><p>{datos.total} registros encontrados</p><div className="alpha-tabla"><table><caption>Catálogo de tareas</caption><thead><tr><th>Tarea</th>{comercial && <th>Precio neto (CLP)</th>}<th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>{datos.registros.map(tareaCatalogo => <tr key={tareaCatalogo.id_tarea}><td>{tareaCatalogo.nombre_tarea}</td>{comercial && <td>{pesos(tareaCatalogo.precio_neto)}</td>}<td>{tareaCatalogo.activo ? 'Activo' : 'Inactivo'}</td><td><button onClick={() => navigate(`/servicios/tareas/${tareaCatalogo.id_tarea}/editar${contexto}`)}>{comercial ? 'Editar' : 'Editar checklist'}</button></td></tr>)}</tbody>
        </table></div>{!datos.total && <p>No hay tareas registradas.</p>}
            <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} />
        </>}
    </section>;
}
