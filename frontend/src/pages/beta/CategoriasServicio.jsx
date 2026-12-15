import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';
/*
 * Categorías de servicio: agrupa servicios como Mantención, Emergencia o Proyecto eléctrico.
 * Permite crear, editar y buscar categorías. «Ver tareas» abre las tareas y precios de esa categoría, que después se utilizan en los presupuestos.
 */

import Paginacion from '../../components/Paginacion';
import '../alpha/alpha.css';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/cliente';
import useListado from '../../hooks/useListado';

export default function CategoriasServicio() {
    const navigate = useNavigate();
    const { usuario } = useAuth();
    const comercial = usuario.rol !== ROLES.SUPERVISOR;
    const { datos, error, cargando, recargar, q: busquedaActual, buscar, pagina, setPagina } = useListado('/api/categorias-servicio');
    const [ficha, setFicha] = useState({ nombre_servicio: '' });
    const [fallo, setFallo] = useState(null);
    const [guardando, setGuardando] = useState(false);
    const [edicion, setEdicion] = useState(null);
    const [falloEdicion, setFalloEdicion] = useState('');
    const entradaEdicion = useRef(null);
    const idEdicion = edicion?.id_categoria_servicio;
    useEffect(() => {
        if (idEdicion) entradaEdicion.current?.focus();
    }, [idEdicion]);
    async function guardar(evento, editar = false) {
        evento.preventDefault();
        setGuardando(true);
        setFallo(null);
        setFalloEdicion('');
        const actual = editar ? edicion : ficha;
        try {
            await api(`/api/categorias-servicio${editar ? `/${actual.id_categoria_servicio}` : ''}`, { method: editar ? 'PUT' : 'POST', body: { nombre_servicio: actual.nombre_servicio } });
            if (editar) setEdicion(null); else setFicha({ nombre_servicio: '' });
            recargar();
        } catch (errorOperacion) {
            if (editar) setFalloEdicion(errorOperacion.errores?.nombre_servicio || errorOperacion.message); else setFallo(errorOperacion);
        }
        finally {
            setGuardando(false);
        }
    }
    return <section className="alpha"><Link className="boton" to="/presupuestos">Volver a presupuestos</Link><h1>Categorías de servicio</h1>
        {comercial && <form onSubmit={guardar}><fieldset className="alpha-campos" disabled={guardando}>
            <legend>Crear categoría</legend>
            <label>Nombre * <input required maxLength={80} value={ficha.nombre_servicio} onChange={evento => setFicha({ ...ficha, nombre_servicio: evento.target.value })} /></label>
            <div className="alpha-ejecutivos"><button type="submit">{guardando ? 'Guardando…' : 'Crear categoría'}</button></div>
        </fieldset></form>}
        {fallo && <p role="alert">{fallo.message} {Object.values(fallo.errores || {}).join('. ')}</p>}
        <h2>Registros</h2>
        <div className="alpha-filtros"><label>Buscar por nombre <input type="search" maxLength={150} value={busquedaActual} disabled={guardando} onChange={evento => {
            setEdicion(null);
            buscar(evento.target.value);
        }} /></label></div>
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {cargando && <p role="status">Cargando…</p>}
        {datos && <><p>{datos.total} registros encontrados</p>
            <div className="alpha-tabla"><table>
                <thead><tr><th>Nombre</th><th>Acciones</th></tr></thead>
                <tbody>{datos.registros.map(categoria => <tr key={categoria.id_categoria_servicio}>
                    {comercial && idEdicion === categoria.id_categoria_servicio ? <td colSpan={2}>
                        <form onSubmit={evento => guardar(evento, true)}>
                            <label>Nombre de la categoría *<input ref={entradaEdicion} required maxLength={80} disabled={guardando} value={edicion.nombre_servicio}
                                aria-invalid={Boolean(falloEdicion)} aria-describedby={falloEdicion ? 'error-categoria-servicio' : undefined}
                                onChange={evento => {
                                    setEdicion({ ...edicion, nombre_servicio: evento.target.value });
                                    setFalloEdicion('');
                                }} /></label>
                            {falloEdicion && <p id="error-categoria-servicio" role="alert">{falloEdicion}</p>}
                            <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
                            <button type="button" disabled={guardando} onClick={() => setEdicion(null)}>Cancelar</button>
                        </form>
                    </td> : <><td>{categoria.nombre_servicio}</td><td>{comercial && <button disabled={guardando} onClick={() => {
                        setEdicion({ ...categoria });
                        setFalloEdicion('');
                    }}>Editar</button>} <button type="button" disabled={guardando} onClick={() => navigate(`/servicios/tareas?${new URLSearchParams({categoria:categoria.id_categoria_servicio,nombre:categoria.nombre_servicio})}`)}>Ver tareas</button></td></>}
                </tr>)}</tbody>
            </table></div>
        </>}
        {datos?.total === 0 && <p>No hay categorías de servicio para esta búsqueda.</p>}
        <Paginacion pagina={pagina} limite={datos?.limite} total={datos?.total} setPagina={valor => {
            if (!guardando) {
            setEdicion(null);
            setPagina(valor);
        }
        }} etiqueta="Paginación" />
    </section>;
}
