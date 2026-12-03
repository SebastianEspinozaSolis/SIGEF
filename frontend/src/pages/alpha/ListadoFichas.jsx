import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../roles';
/*
 * Listado compartido para consultar clientes, proveedores o categorías de artículos.
 * El tipo de ficha determina las columnas y los enlaces de creación o edición; mantiene búsqueda y páginas.
 */

import { Link, useLocation, useSearchParams } from 'react-router-dom';
import useRegistro from '../../hooks/useRegistro';
import { fichas, areasCliente, camposBanco, camposEjecutivo } from './configuracionFichas';
import './alpha.css';

// Cada contacto conserva sus datos completos, visibles al desplegar su resumen.
function ContactoDesplegable({ contacto }) {
    return <details className="alpha-detalle-ficha">
        <summary>{contacto.nombre} — {contacto.cargo}</summary>
        <dl>{camposEjecutivo.map(([campo, etiqueta]) => <div key={campo}>
            <dt>{etiqueta}</dt><dd>{contacto[campo]}</dd>
        </div>)}</dl>
    </details>;
}

export default function ListadoFichas({ tipo }) {
    const location = useLocation();
    const { usuario } = useAuth();
    const [parametros, setParametros] = useSearchParams();
    const busqueda = parametros.get('q') || '';
    const paginaEntrada = Number(parametros.get('pagina') || 1);
    const pagina = Number.isSafeInteger(paginaEntrada) && paginaEntrada > 0 ? paginaEntrada : 1;
    const { titulo, id, campos } = fichas[tipo];
    const base = `/alpha/${tipo}`;
    const { datos, error, cargando, recargar } = useRegistro(`/api/${tipo}?${new URLSearchParams({ q: busqueda, pagina })}`, 250);
    const errorListado = error?.message;
    function cambiarConsulta(q, pagina) {
        setParametros({ q, pagina: String(pagina) }, { replace: true });
    }
    return <section className="alpha">
        <Link to="/">Volver al inicio</Link>
        <h1>{titulo}</h1>
        {location.state?.mensaje && <p role="status">{location.state.mensaje}</p>}
        <Link to={`${base}/nuevo${location.search}`}>{tipo === 'proveedores' ? 'Nuevo proveedor' : 'Nuevo cliente'}</Link>
            <h2>Registros</h2>
            <label>Buscar {tipo === 'categorias' ? 'por nombre' : 'por RUT o razón social'}
                <input type="search" maxLength={150} value={busqueda}
                    onChange={(e) => { cambiarConsulta(e.target.value, 1); }} />
            </label>
            {errorListado && <p role="alert">No se pudo cargar el listado: {errorListado}
                <button onClick={recargar}>Reintentar</button></p>}
            {cargando ? <p role="status">Cargando…</p> : !errorListado && <>
                <p>{datos.total} registros encontrados</p>
                <div className="alpha-tabla"><table>
                    <thead><tr>{campos.map(([campo, etiqueta]) => <th key={campo}>{etiqueta}</th>)}{tipo === 'proveedores' && <th>Ejecutivos comerciales</th>}
                        {tipo === 'proveedores' && <th>Cuentas bancarias</th>}
                        {tipo === 'clientes' && areasCliente.map(([lista, tituloArea]) => <th key={lista}>{tituloArea}</th>)}<th>Acciones</th></tr></thead>
                    <tbody>{datos.registros.map((registro) => <tr key={registro[id]}>
                        {campos.map(([campo]) => <td key={campo}>{registro[campo === 'id_region' ? 'region' : campo === 'id_comuna' ? 'comuna' : campo] || '—'}</td>)}
                        {tipo === 'proveedores' && <td>{registro.ejecutivos?.length ? <ul className="alpha-detalles-ficha">
                            {registro.ejecutivos.map((e) => <li key={e.id_ejecutivo}><ContactoDesplegable contacto={e} /></li>)}
                        </ul> : 'Sin ejecutivos'}</td>}
                        {tipo === 'proveedores' && <td>{registro.cuentas_bancarias?.length ? <ul className="alpha-detalles-ficha">{registro.cuentas_bancarias.map((cuenta) =>
                            <li key={cuenta.id_datos_bancarios}><details className="alpha-detalle-ficha">
                                <summary>{cuenta.banco} · {cuenta.tipo_cuenta} · termina en {String(cuenta.numero_cuenta).slice(-4)} · <strong>{cuenta.activo ? 'Activa' : 'Inactiva'}</strong></summary>
                                <dl>{camposBanco.map(([campo, etiqueta]) => <div key={campo}><dt>{etiqueta}</dt><dd>{cuenta[campo]}</dd></div>)}</dl>
                            </details></li>)}</ul> : 'Sin cuentas bancarias'}</td>}
                        {tipo === 'clientes' && areasCliente.map(([lista]) => <td key={lista}>{registro[lista]?.length ? <ul className="alpha-detalles-ficha">
                            {registro[lista].map((c) => <li key={c.id_contacto}><ContactoDesplegable contacto={c} /></li>)}
                        </ul> : 'Sin contactos'}</td>)}
                        <td><Link to={`${base}/${registro[id]}/editar${location.search}`}>Editar</Link>{tipo === 'clientes' && <div className="alpha-accesos-cliente">
                            <Link to={`/beta/presupuestos?${new URLSearchParams({ id_cliente: registro.id_cliente, cliente: registro.razon_social })}`}>Presupuestos</Link>
                            {usuario.rol === ROLES.ADMIN && <Link to={`/beta/obras?${new URLSearchParams({ id_cliente: registro.id_cliente, cliente: registro.razon_social })}`}>Obras</Link>}
                            {[ROLES.ADMIN, ROLES.ADMINISTRACION].includes(usuario.rol) && <Link to={`/beta/facturas-clientes?${new URLSearchParams({ id_cliente: registro.id_cliente, cliente: registro.razon_social })}`}>Documentos</Link>}
                        </div>}{tipo === 'proveedores' && <> <Link to={`/alpha/proveedores/${registro[id]}/documentos/nuevo`}>Crear documento</Link> <Link to={`/alpha/proveedores/${registro[id]}/documentos`}>Documentos</Link></>}</td>
                    </tr>)}</tbody>
                </table></div>
                {datos.registros.length === 0 && <p>No hay registros para esta búsqueda.</p>}
                <nav aria-label="Paginación">
                    <button disabled={pagina <= 1} onClick={() => { cambiarConsulta(busqueda, pagina - 1); }}>Anterior</button>
                    <span>Página {pagina}</span>
                    <button disabled={pagina * datos.limite >= datos.total} onClick={() => { cambiarConsulta(busqueda, pagina + 1); }}>Siguiente</button>
                </nav>
            </>}
    </section>;
}
