/*
 * Listado y apertura de conteos de inventario físico.
 * Desde aquí se accede al detalle del conteo para comparar lo encontrado en bodega con lo registrado por el sistema.
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/cliente';
import useRegistro from '../../hooks/useRegistro';
import './alpha.css';

export default function InventarioFisico() {
    const navigate = useNavigate();
    const [pagina, setPagina] = useState(1);
    const [estado, setEstado] = useState('');
    const [creando, setCreando] = useState(false);
    const [errorCrear, setErrorCrear] = useState('');

    const { datos, error, cargando, recargar } = useRegistro(`/api/inventario-fisico?${new URLSearchParams({ pagina, estado })}`);

    async function crear() {
        setCreando(true);
        setErrorCrear('');
        try {
            const inventario = await api('/api/inventario-fisico', { method: 'POST' });
            navigate(`/inventario/conteos/${inventario.id_inventario}`);
        } catch (errorOperacion) {
            setErrorCrear(errorOperacion.message);
        }
        finally {
            setCreando(false);
        }
    }

    return <section className="alpha">
        <Link className="boton" to="/"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver al inicio</Link>
        <h1>Inventario físico</h1>
        <p>Cuenta los materiales de bodega, excluyendo lo asignado a técnicos. Finalizar el conteo no cambia las existencias.</p>
        <button disabled={creando} onClick={crear}>{creando ? 'Creando…' : 'Crear conteo'}</button>
        {errorCrear && <p role="alert">{errorCrear}</p>}
        <div className="alpha-filtros"><label>Estado
            <select value={estado} onChange={(evento) => {
                setEstado(evento.target.value);
                setPagina(1);
            }}>
                <option value="">Todos</option><option>En proceso</option><option>Finalizado</option>
            </select>
        </label></div>
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {cargando ? <p role="status">Cargando conteos…</p> : !error && <>
            <div className="alpha-tabla"><table>
                <thead><tr><th>Conteo</th><th>Fecha</th><th>Estado</th><th>Artículos contados</th><th>Con diferencia</th><th>Acciones</th></tr></thead>
                <tbody>{datos.registros.map((indice) => <tr key={indice.id_inventario}>
                    <td>#{indice.id_inventario}</td><td>{new Date(indice.fecha_conteo).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</td><td>{indice.estado}</td>
                    <td>{indice.total_contados ?? 0}</td><td>{indice.total_con_diferencia ?? 0}</td>
                    <td><Link className="boton" to={`/inventario/conteos/${indice.id_inventario}`}>{indice.estado === 'En proceso' ? 'Continuar conteo' : 'Ver detalle'}</Link></td>
                </tr>)}</tbody>
            </table></div>
            {datos.registros.length === 0 && <p>No hay conteos para este filtro.</p>}
            <nav aria-label="Paginación de inventarios">
                <button disabled={pagina <= 1} onClick={() => {
                    setPagina((paginaActual) => paginaActual - 1);
                }}>Anterior</button>
                <span>Página {pagina}</span><button disabled={pagina * datos.limite >= datos.total} onClick={() => {
                    setPagina((paginaActual) => paginaActual + 1);
                }}>Siguiente</button>
            </nav>
        </>}
    </section>;
}
