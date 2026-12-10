/*
 * Listado de documentos de proveedores: permite buscarlos y acceder a su registro o consulta.
 * El documento comercial y la recepción física de materiales siguen pasos separados.
 */

import { pesos } from '../../utils/importes';
import { Fragment, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import './alpha.css';

import { tiposDocumento } from './configuracionFichas';
export default function DocumentosProveedor() {
    const { proveedor } = useParams();
    const [pagina, setPagina] = useState(1);
    const [detalleAbierto, setDetalleAbierto] = useState(null);
    // La ficha no se vuelve a descargar al cambiar la página de documentos.
    const ficha = useRegistro(`/api/proveedores/${proveedor}`);
    const listado = useRegistro(`/api/documentos-proveedor/${proveedor}?pagina=${pagina}`);
    const cargando = ficha.cargando || listado.cargando;
    const error = ficha.error || listado.error;
    function reintentar() { ficha.recargar(); listado.recargar(); }
    return <section className="alpha">
        <Link className="boton" to="/compras/proveedores">Volver a proveedores</Link>
        <header className="encabezado-pagina"><h1>Documentos del proveedor</h1>
            {!cargando && !error && <Link className="boton-principal" to={`/compras/proveedores/${proveedor}/documentos/nuevo`}><i className="bi bi-plus-lg" aria-hidden="true" /> Nuevo documento</Link>}
        </header>
        {cargando ? <p role="status">Cargando…</p> : error ? <ErrorCarga mostrarVolver={false} error={error} noEncontrado="Proveedor no encontrado."
            volver="/compras/proveedores" etiqueta="Volver a proveedores" reintentar={reintentar} /> : <>
            <div className="alpha-cardex-articulo"><div><p>RUT {ficha.datos.rut_proveedor}</p><h2>{ficha.datos.razon_social}</h2></div></div>
            <p>{listado.datos.total} documentos registrados.</p>
            <div className="alpha-tabla"><table><thead><tr><th>Documento</th><th>Registrado</th><th>Total (CLP)</th><th>Saldo pendiente (CLP)</th><th>Estado de pago</th><th>Acciones</th></tr></thead>
                <tbody>{listado.datos.registros.map((d) => <Fragment key={d.id_documento}><tr>
                    <td><strong>{tiposDocumento.find(([valor]) => valor === d.tipo_documento)?.[1] || d.tipo_documento} · {d.folio}</strong>{d.es_factura_guias && <p>Factura de guías</p>}</td>
                    <td>{new Date(d.fecha_ingreso).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}</td>
                    <td>{pesos(d.total)}</td><td>{d.tipo_documento === 'guia_despacho' || d.saldo_pendiente == null ? '—' : pesos(d.saldo_pendiente)}</td>
                    <td>{d.tipo_documento === 'boleta' ? 'Pagada (pago incluido)' : d.tipo_documento === 'guia_despacho' ? 'Sin deuda' : d.estado_pago}</td>
                    <td><div className="alpha-acciones-ficha"><Link className="boton" to={`/compras/proveedores/${proveedor}/documentos/${d.id_documento}/comprobante`}>Ver comprobante</Link>
                        {d.tipo_documento !== 'nota_credito' && Number(d.total_pagado) === 0 && <Link className="boton" to={`/compras/proveedores/${proveedor}/documentos/${d.id_documento}/editar`}>Editar</Link>}
                        {d.tipo_documento === 'factura' && <Link className="boton" to={`/compras/proveedores/${proveedor}/documentos/${d.id_documento}/pagos`}>Pagos</Link>}
                        <div className="alpha-acciones-detalle"><button type="button" aria-expanded={detalleAbierto === d.id_documento} aria-controls={`detalle-documento-${d.id_documento}`} onClick={() => setDetalleAbierto(detalleAbierto === d.id_documento ? null : d.id_documento)}>{detalleAbierto === d.id_documento ? 'Ocultar detalle' : 'Ver detalle'}</button></div>
                    </div></td>
                </tr>{detalleAbierto === d.id_documento && <tr id={`detalle-documento-${d.id_documento}`}><td colSpan={6}><dl className="alpha-articulo-detalle">
                    <div><dt>Fecha y hora de registro</dt><dd>{new Date(d.fecha_ingreso).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</dd></div>
                    <div><dt>Pagado (CLP)</dt><dd>{d.tipo_documento === 'guia_despacho' || d.saldo_pendiente == null ? 'No aplica' : pesos(d.total_pagado)}</dd></div>
                    <div><dt>Notas de crédito aplicadas (CLP)</dt><dd>{pesos(d.total_notas_credito || 0)}</dd></div>
                </dl></td></tr>}</Fragment>)}</tbody></table></div>
            {!listado.datos.registros.length && <p>No hay documentos registrados.</p>}
            <nav aria-label="Páginas de documentos"><button disabled={pagina <= 1} onClick={() => { setDetalleAbierto(null); setPagina((p) => p - 1); }}>Anterior</button>
                <span>Página {pagina}</span><button disabled={pagina * listado.datos.limite >= listado.datos.total} onClick={() => { setDetalleAbierto(null); setPagina((p) => p + 1); }}>Siguiente</button></nav>
        </>}
    </section>;
}
