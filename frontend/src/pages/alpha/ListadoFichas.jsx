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
import { Fragment, useState } from 'react';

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
    const [detalleAbierto, setDetalleAbierto] = useState(null);
    const location = useLocation();
    const { usuario } = useAuth();
    const [parametros, setParametros] = useSearchParams();
    const busqueda = parametros.get('q') || '';
    const paginaEntrada = Number(parametros.get('pagina') || 1);
    const pagina = Number.isSafeInteger(paginaEntrada) && paginaEntrada > 0 ? paginaEntrada : 1;
    const { titulo, id, campos } = fichas[tipo];
    const esFicha = tipo === 'clientes' || tipo === 'proveedores';
    const base = `${tipo === 'clientes' ? '/clientes' : tipo === 'proveedores' ? '/compras/proveedores' : '/inventario/categorias'}`;
    const { datos, error, cargando, recargar } = useRegistro(`/api/${tipo}?${new URLSearchParams({ q: busqueda, pagina })}`, 250);
    const errorListado = error?.message;
    function cambiarConsulta(busquedaActual, pagina) {
        setDetalleAbierto(null);
        setParametros({ q: busquedaActual, pagina: String(pagina) }, { replace: true });
    }
    return <section className="alpha">
        <Link className="boton" to="/">Volver al inicio</Link>
        <header className="encabezado-pagina">
            <h1>{titulo}</h1>
            {esFicha && <Link className="boton-principal" to={`${base}/nuevo${location.search}`}><i className="bi bi-plus-lg" aria-hidden="true" /> {tipo === 'clientes' ? 'Nuevo cliente' : 'Nuevo proveedor'}</Link>}
        </header>
        {location.state?.mensaje && <p role="status">{location.state.mensaje}</p>}
        {!esFicha && <Link className="boton" to={`${base}/nuevo${location.search}`}>Nuevo registro</Link>}
            <h2>Registros</h2>
            <label>Buscar {tipo === 'categorias' ? 'por nombre' : 'por RUT o razón social'}
                <input type="search" maxLength={150} value={busqueda}
                    onChange={(evento) => {
                        cambiarConsulta(evento.target.value, 1);
                    }} />
            </label>
            {errorListado && <p role="alert">No se pudo cargar el listado: {errorListado}
                <button onClick={recargar}>Reintentar</button></p>}
            {cargando ? <p role="status">Cargando…</p> : !errorListado && <>
                <p>{datos.total} registros encontrados</p>
                <div className="alpha-tabla"><table>
                    <thead><tr>{esFicha ? <><th>{tipo === 'clientes' ? 'Cliente' : 'Proveedor'}</th><th>Ubicación</th></> : campos.map(([campo, etiqueta]) => <th key={campo}>{etiqueta}</th>)}{tipo === 'proveedores' && <th>Ejecutivos comerciales</th>}
                        {tipo === 'proveedores' && <th>Cuentas bancarias</th>}
                        {tipo === 'clientes' && <th>Contactos</th>}<th>Acciones</th></tr></thead>
                    <tbody>{datos.registros.map((registro) => <Fragment key={registro[id]}><tr>
                        {esFicha ? <>
                            <td><strong>{registro.razon_social}</strong><p>{registro[tipo === 'clientes' ? 'rut_cliente' : 'rut_proveedor']}</p>
                            </td>
                            <td>{registro.comuna || '—'}<p>{registro.region || '—'}</p></td>
                        </> : campos.map(([campo]) => <td key={campo}>{registro[campo] || '—'}</td>)}
                        {tipo === 'proveedores' && <td>{registro.ejecutivos?.length ? <details className="alpha-detalle-ficha"><summary>Ver ejecutivos ({registro.ejecutivos.length})</summary><ul className="alpha-detalles-ficha">
                            {registro.ejecutivos.map((ejecutivo) => <li key={ejecutivo.id_ejecutivo}><ContactoDesplegable contacto={ejecutivo} /></li>)}
                        </ul></details> : 'Sin ejecutivos'}</td>}
                        {tipo === 'proveedores' && <td>{registro.cuentas_bancarias?.length ? <details className="alpha-detalle-ficha"><summary>Ver cuentas ({registro.cuentas_bancarias.length})</summary><ul className="alpha-detalles-ficha">{registro.cuentas_bancarias.map((cuenta) =>
                            <li key={cuenta.id_datos_bancarios}><details className="alpha-detalle-ficha">
                                <summary>{cuenta.banco} · {cuenta.tipo_cuenta} · termina en {String(cuenta.numero_cuenta).slice(-4)} · <strong>{cuenta.activo ? 'Activa' : 'Inactiva'}</strong></summary>
                                <dl>{camposBanco.map(([campo, etiqueta]) => <div key={campo}><dt>{etiqueta}</dt><dd>{cuenta[campo]}</dd></div>)}</dl>
                            </details></li>)}</ul></details> : 'Sin cuentas bancarias'}</td>}
                        {tipo === 'clientes' && <td>{areasCliente.map(([lista, tituloArea]) => <div key={lista}>{registro[lista]?.length ? <details className="alpha-detalle-ficha"><summary>{tituloArea} ({registro[lista].length})</summary><ul className="alpha-detalles-ficha">
                            {registro[lista].map((contacto) => <li key={contacto.id_contacto}><ContactoDesplegable contacto={contacto} /></li>)}
                        </ul></details> : <p>{tituloArea}: sin contactos</p>}</div>)}</td>}
                        <td><div className="alpha-acciones-ficha">
                            <Link className="boton" to={`${base}/${registro[id]}/editar${location.search}`}>Editar</Link>{tipo === 'clientes' && <>
                            <Link className="boton" to={`/presupuestos?${new URLSearchParams({ id_cliente: registro.id_cliente, cliente: registro.razon_social })}`}>Presupuestos</Link>
                            {usuario.rol === ROLES.ADMIN && <Link className="boton" to={`/obras?${new URLSearchParams({ id_cliente: registro.id_cliente, cliente: registro.razon_social })}`}>Obras</Link>}
                            {[ROLES.ADMIN, ROLES.ADMINISTRACION].includes(usuario.rol) && <Link className="boton" to={`/facturas-clientes?${new URLSearchParams({ id_cliente: registro.id_cliente, cliente: registro.razon_social })}`}>Documentos</Link>}
                        </>}{tipo === 'proveedores' && <> <Link className="boton" to={`/compras/proveedores/${registro[id]}/documentos/nuevo`}>Crear documento</Link> <Link className="boton" to={`/compras/proveedores/${registro[id]}/documentos`}>Documentos</Link></>}
                        {esFicha && <div className="alpha-acciones-detalle"><button type="button" aria-expanded={detalleAbierto === registro[id]} aria-controls={`detalle-${tipo}-${registro[id]}`}
                            onClick={() => setDetalleAbierto(detalleAbierto === registro[id] ? null : registro[id])}>{detalleAbierto === registro[id] ? 'Ocultar detalle' : 'Ver detalle'}</button></div>}
                        </div></td>
                    </tr>
                        {esFicha && detalleAbierto === registro[id] && <tr id={`detalle-${tipo}-${registro[id]}`}><td colSpan={tipo === 'clientes' ? 4 : 5}>
                            <dl className="alpha-articulo-detalle" aria-label={`Detalle de ${registro.razon_social}`}>
                                {campos.filter(([campo]) => !['razon_social','rut_cliente','rut_proveedor','id_region','id_comuna'].includes(campo)).map(([campo, etiqueta]) => <div key={campo}><dt>{etiqueta}</dt><dd>{registro[campo] || '—'}</dd></div>)}
                            </dl>
                        </td></tr>}
                    </Fragment>)}</tbody>
                </table></div>
                {datos.registros.length === 0 && <p>No hay registros para esta búsqueda.</p>}
                <nav aria-label="Paginación">
                    <button disabled={pagina <= 1} onClick={() => {
                        cambiarConsulta(busqueda, pagina - 1);
                    }}>Anterior</button>
                    <span>Página {pagina}</span>
                    <button disabled={pagina * datos.limite >= datos.total} onClick={() => {
                        cambiarConsulta(busqueda, pagina + 1);
                    }}>Siguiente</button>
                </nav>
            </>}
    </section>;
}
