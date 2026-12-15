import { nombreUnidad } from '../utils/movimientos';
import { cantidadVisible } from '../utils/movimientos';
/*
 * Alertas del menú principal: muestra situaciones que requieren atención según el perfil.
 * Consulta el backend y ofrece accesos al apartado correspondiente; conserva los estados de carga y error al rediseñar las tarjetas.
 */

import { pesos } from '../utils/importes';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import useRegistro from '../hooks/useRegistro';
import { ROLES } from '../roles';

const alertas = [
    { tipo: 'stock', titulo: 'Stock en mínimo o bajo', descripcion: 'Disponible en bodega igual o inferior al mínimo.' },
    { tipo: 'presupuestos-pendientes', titulo: 'Presupuestos pendientes de aprobación', descripcion: 'Presupuestos pendientes de revisión y decisión.' },
    { tipo: 'por-vencer', titulo: 'Proveedores: facturas próximas a vencer', descripcion: 'Pendientes de pago: vencen hoy o en los próximos 7 días.' },
    { tipo: 'vencidas', titulo: 'Proveedores: facturas vencidas', descripcion: 'El vencimiento pasó y siguen pendientes de pago.' },
    { tipo: 'clientes-por-vencer', titulo: 'Clientes: facturas próximas a vencer', descripcion: 'Pendientes de cobro: vencen hoy o en los próximos 7 días.' },
    { tipo: 'clientes-vencidas', titulo: 'Clientes: facturas vencidas', descripcion: 'El vencimiento pasó y mantienen saldo por cobrar.' },
    { tipo: 'obras-por-cerrar', titulo: 'Obras pendientes de cierre', descripcion: 'Todas las hojas de las tareas contratadas están completadas. Revisar y finalizar.' },
];

const UNIDADES = { stock: ['artículo', 'artículos'], 'obras-por-cerrar': ['obra', 'obras'], 'presupuestos-pendientes': ['presupuesto', 'presupuestos'] };

export default function AlertasInicio({ rol }) {
    // Cambiar este contador renueva las tarjetas y vuelve a consultar sus alertas.
    const [recarga, setRecarga] = useState(0);
    if (![ROLES.ADMIN, ROLES.ADMINISTRACION, ROLES.BODEGA, ROLES.SUPERVISOR].includes(rol)) return null;
    const visibles = alertas.filter(alerta => alerta.tipo === 'presupuestos-pendientes'
        ? [ROLES.ADMIN, ROLES.ADMINISTRACION].includes(rol)
        : alerta.tipo === 'obras-por-cerrar' ? [ROLES.ADMIN, ROLES.SUPERVISOR].includes(rol)
        : rol === ROLES.ADMIN || rol === ROLES.ADMINISTRACION || (rol === ROLES.BODEGA && alerta.tipo === 'stock'));
    return <section aria-labelledby="titulo-alertas">
        <div className="alpha-alertas-titulo"><h2 id="titulo-alertas">Alertas</h2>
            <button type="button" onClick={() => setRecarga(recargaActual => recargaActual + 1)}><i className="bi bi-arrow-clockwise" aria-hidden="true" /> Actualizar</button>
        </div>
        <div className={`alpha-alertas${[ROLES.ADMIN, ROLES.ADMINISTRACION].includes(rol) ? ' alpha-alertas-parejas' : ''}`}>{visibles
            .map(alerta => <TarjetaAlerta key={`${rol}-${alerta.tipo}-${recarga}`} {...alerta} rol={rol} />)}</div>
    </section>;
}

function TarjetaAlerta({ tipo, titulo, descripcion, rol }) {
    const [pagina, setPagina] = useState(1);
    const { datos, error, cargando, recargar } = useRegistro(`/api/alertas/${tipo}?${new URLSearchParams({ pagina })}`);
    const total = !cargando && !error ? datos?.total : null;
    return <article className={`alpha-alerta${total === 0 ? ' alpha-alerta-vacia' : ''}`}>
        <header className="alpha-alerta-encabezado"><h3>{titulo}</h3>
            {total != null && <span className={`alpha-alerta-contador${total ? ' alpha-alerta-pendiente' : ''}`}>
                {total} {UNIDADES[tipo]?.[total === 1 ? 0 : 1] ?? (total === 1 ? 'factura' : 'facturas')}
            </span>}
        </header>
        {total !== 0 && <p>{descripcion}</p>}
        {cargando ? <p role="status">Cargando alertas…</p> : error
            ? <p role="alert">{error.message}<button onClick={recargar}>Reintentar</button></p>
            : <>
                {!datos.total && <p className="alpha-alerta-ok"><i className="bi bi-check-circle-fill" aria-hidden="true" /> Todo al día</p>}
                <ul>{datos.registros.map(registroAlerta => <li key={tipo === 'stock' ? registroAlerta.id_articulo : tipo === 'obras-por-cerrar' ? registroAlerta.id_obra : tipo === 'presupuestos-pendientes' ? registroAlerta.id_presupuesto : registroAlerta.id_documento}>
                    {tipo === 'obras-por-cerrar' ? <>
                        <Link className="boton" to={`/obras/${registroAlerta.id_obra}`}>{registroAlerta.nombre_obra} — {registroAlerta.razon_social}</Link>
                        <p>Tareas completadas. Pendiente de revisión y cierre.</p>
                    </> : tipo === 'presupuestos-pendientes' ? <>
                        <Link className="boton" to={`/presupuestos/${registroAlerta.id_presupuesto}`}>Presupuesto #{registroAlerta.id_presupuesto} — {registroAlerta.razon_social}</Link>
                        <p>Total: {pesos(registroAlerta.monto_total)} CLP · Origen: {registroAlerta.origen}</p>
                    </> : tipo === 'stock' ? <>
                        {[ROLES.ADMIN, ROLES.BODEGA].includes(rol)
                            ? <Link className="boton" to={`/inventario/articulos/${registroAlerta.id_articulo}/movimientos`}>{registroAlerta.codigo_interno} — {registroAlerta.nombre}</Link>
                            : <span>{registroAlerta.codigo_interno} — {registroAlerta.nombre}</span>}
                        <p>Disponible: {cantidadVisible(registroAlerta.stock_disponible)} {nombreUnidad(registroAlerta.unidad_medida)} · Mínimo: {cantidadVisible(registroAlerta.stock_minimo)} {nombreUnidad(registroAlerta.unidad_medida)}</p>
                    </> : <>
                        <Link className="boton" to={tipo.startsWith('clientes-')?`/facturas-clientes/${registroAlerta.id_documento}`:`/compras/proveedores/${registroAlerta.id_proveedor}/documentos/${registroAlerta.id_documento}/comprobante`}>Factura {registroAlerta.folio} — {registroAlerta.razon_social}</Link>
                        <p>Vencimiento: {String(registroAlerta.fecha_vencimiento).slice(0, 10).split('-').reverse().join('-')}</p>
                        <p>Saldo pendiente: {pesos(registroAlerta.saldo_pendiente)} CLP</p>
                        {registroAlerta.dias_restantes!=null && <p>{registroAlerta.dias_restantes<0?`Vencida hace ${Math.abs(registroAlerta.dias_restantes)} días`:registroAlerta.dias_restantes===0?'Vence hoy':`Vence en ${registroAlerta.dias_restantes} días`}</p>}
                    </>}
                </li>)}</ul>
                {datos.total > datos.limite && <nav aria-label={`Páginas de ${titulo.toLowerCase()}`}>
                    <button disabled={pagina <= 1} onClick={() => setPagina(paginaActual => paginaActual - 1)}>Anterior</button>
                    <span>Página {pagina}</span>
                    <button disabled={pagina * datos.limite >= datos.total} onClick={() => setPagina(paginaActual => paginaActual + 1)}>Siguiente</button>
                </nav>}
            </>}
    </article>;
}
