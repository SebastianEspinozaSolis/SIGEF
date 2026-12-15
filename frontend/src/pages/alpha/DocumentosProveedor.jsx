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
    function reintentar() {
        ficha.recargar();
        listado.recargar();
    }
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
                <tbody>{listado.datos.registros.map((documentoGuardado) => <Fragment key={documentoGuardado.id_documento}><tr>
                    <td><strong>{tiposDocumento.find(([valor]) => valor === documentoGuardado.tipo_documento)?.[1] || documentoGuardado.tipo_documento} · {documentoGuardado.folio}</strong>{documentoGuardado.es_factura_guias && <p>Factura de guías</p>}</td>
                    <td>{new Date(documentoGuardado.fecha_ingreso).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}</td>
                    <td>{pesos(documentoGuardado.total)}</td><td>{documentoGuardado.tipo_documento === 'guia_despacho' || documentoGuardado.saldo_pendiente == null ? '—' : pesos(documentoGuardado.saldo_pendiente)}</td>
                    <td>{documentoGuardado.tipo_documento === 'boleta' ? 'Pagada (pago incluido)' : documentoGuardado.tipo_documento === 'guia_despacho' ? 'Sin deuda' : documentoGuardado.estado_pago}</td>
                    <td><div className="alpha-acciones-ficha"><Link className="boton" to={`/compras/proveedores/${proveedor}/documentos/${documentoGuardado.id_documento}/comprobante`}>Ver comprobante</Link>
                        {documentoGuardado.tipo_documento !== 'nota_credito' && Number(documentoGuardado.total_pagado) === 0 && <Link className="boton" to={`/compras/proveedores/${proveedor}/documentos/${documentoGuardado.id_documento}/editar`}>Editar</Link>}
                        {documentoGuardado.tipo_documento === 'factura' && <Link className="boton" to={`/compras/proveedores/${proveedor}/documentos/${documentoGuardado.id_documento}/pagos`}>Pagos</Link>}
                        <div className="alpha-acciones-detalle"><button type="button" aria-expanded={detalleAbierto === documentoGuardado.id_documento} aria-controls={`detalle-documento-${documentoGuardado.id_documento}`} onClick={() => setDetalleAbierto(detalleAbierto === documentoGuardado.id_documento ? null : documentoGuardado.id_documento)}>{detalleAbierto === documentoGuardado.id_documento ? 'Ocultar detalle' : 'Ver detalle'}</button></div>
                    </div></td>
                </tr>{detalleAbierto === documentoGuardado.id_documento && <tr id={`detalle-documento-${documentoGuardado.id_documento}`}><td colSpan={6}><dl className="alpha-articulo-detalle">
                    <div><dt>Fecha y hora de registro</dt><dd>{new Date(documentoGuardado.fecha_ingreso).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</dd></div>
                    <div><dt>Pagado (CLP)</dt><dd>{documentoGuardado.tipo_documento === 'guia_despacho' || documentoGuardado.saldo_pendiente == null ? 'No aplica' : pesos(documentoGuardado.total_pagado)}</dd></div>
                    <div><dt>Notas de crédito aplicadas (CLP)</dt><dd>{pesos(documentoGuardado.total_notas_credito || 0)}</dd></div>
                </dl></td></tr>}</Fragment>)}</tbody></table></div>
            {!listado.datos.registros.length && <p>No hay documentos registrados.</p>}
            <nav aria-label="Páginas de documentos"><button disabled={pagina <= 1} onClick={() => {
                setDetalleAbierto(null);
                setPagina((paginaActual) => paginaActual - 1);
            }}>Anterior</button>
                <span>Página {pagina}</span><button disabled={pagina * listado.datos.limite >= listado.datos.total} onClick={() => {
                    setDetalleAbierto(null);
                    setPagina((paginaActual) => paginaActual + 1);
                }}>Siguiente</button></nav>
        </>}
    </section>;
}
