import { useSearchParams } from 'react-router-dom';
/*
 * Listado de presupuestos para consultar propuestas y acceder a su creación o revisión.
 * Permite distinguir sus estados y abrir el detalle; la aprobación es el paso previo a crear una obra.
 */

import { pesos } from '../../utils/importes';
import Paginacion from '../../components/Paginacion';
import '../alpha/alpha.css';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import useListado from '../../hooks/useListado';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';

export default function Presupuestos() {
    const [parametros, setParametros] = useSearchParams();
    const cliente = parametros.get('id_cliente') || '';
    const nombreCliente = parametros.get('cliente') || `#${cliente}`;
    const navigate = useNavigate();
    const { usuario } = useAuth();
    const soloAprobados = usuario.rol === ROLES.SUPERVISOR;
    const gestionaObras = [ROLES.ADMIN, ROLES.SUPERVISOR].includes(usuario.rol);
    const [estado, setEstado] = useState('');
    const { datos, error, cargando, recargar, q: busquedaActual, buscar, pagina, setPagina } = useListado(`/api/presupuestos?estado=${encodeURIComponent(soloAprobados ? 'Aprobado' : estado)}&id_cliente=${encodeURIComponent(cliente)}`);
    return <section className="alpha">
        <header className="encabezado-pagina">
            <h1>{soloAprobados ? 'Presupuestos aprobados' : 'Presupuestos'}</h1>
            {!soloAprobados && <Link className="boton-principal" to={`/presupuestos/nuevo${cliente ? `?${new URLSearchParams({ id_cliente: cliente, cliente: nombreCliente })}` : ''}`}><i className="bi bi-plus-lg" aria-hidden="true" /> Nuevo presupuesto</Link>}
        </header>
        <p><Link className="boton" to="/servicios/categorias">{soloAprobados ? 'Checklist de tareas' : 'Catálogo de servicios y precios'}</Link></p>
        {gestionaObras && <p><Link className="boton" to="/obras">Obras</Link></p>}
        {cliente && <p>Cliente: <strong>{nombreCliente}</strong> · <button type="button" onClick={() => {
            const nuevos = new URLSearchParams(parametros);
            nuevos.delete('id_cliente');
            nuevos.delete('cliente');
            setPagina(1);
            setParametros(nuevos);
        }}>Quitar filtro</button></p>}
        <h2>Registros</h2>
        <div className="alpha-filtros"><label>Buscar cliente o presupuesto <input type="search" value={busquedaActual} onChange={evento => buscar(evento.target.value)} /></label>
        {!soloAprobados && <label>Estado <select value={estado} onChange={evento => {
            setEstado(evento.target.value);
            setPagina(1);
        }}>
            <option value="">Todos</option>{['Pendiente', 'Aprobado', 'Rechazado'].map(evento => <option key={evento}>{evento}</option>)}
        </select></label>}</div>
        {error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {cargando && <p role="status">Cargando…</p>}
        {datos && <><p>{datos.total} registros encontrados</p><div className="alpha-tabla"><table><caption>Presupuestos registrados</caption><thead><tr><th>Número</th><th>Cliente</th><th>Monto total (CLP)</th><th>Estado</th><th>Acciones</th></tr></thead>
            <tbody>{datos.registros.map(pago => <tr key={pago.id_presupuesto}>
                <td>{pago.id_presupuesto}</td><td>{pago.razon_social}</td><td>{pesos(pago.monto_total)}</td><td>{pago.estado}</td>
                <td><div className="alpha-acciones-ficha"><button type="button" onClick={() => navigate(`/presupuestos/${pago.id_presupuesto}`)}>{pago.estado === 'Pendiente' ? 'Ver / editar' : 'Ver'}</button>
                    {gestionaObras && pago.estado === 'Aprobado' && !pago.id_obra && <Link className="boton" to={`/obras/nuevo?presupuesto=${pago.id_presupuesto}`}><i className="bi bi-plus-lg" aria-hidden="true" /> Crear obra</Link>}
                    {gestionaObras && pago.id_obra && <button type="button" onClick={() => navigate(`/obras/${pago.id_obra}`)}>Ver obra</button>}</div></td>
            </tr>)}</tbody></table></div>
            {!datos.total && <p>No hay presupuestos.</p>}
            <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} etiqueta="Paginación" />
        </>}
    </section>;
}
