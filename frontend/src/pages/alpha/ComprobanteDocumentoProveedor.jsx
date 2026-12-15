import { nombreUnidad } from '../../utils/movimientos';
/*
 * Comprobante de un documento registrado: muestra sus datos, productos, descuentos y totales.
 * Permite consultar el resultado y acceder a su exportación; no vuelve a registrar la compra ni a mover existencias.
 */

import { pesos } from '../../utils/importes';
import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, descargar } from '../../api/cliente';
import ErrorCarga from '../../components/ErrorCarga';
import { tiposDocumento } from './configuracionFichas';
import './alpha.css';
import './comprobante.css';

const cantidad = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3 });
// Las fechas DATE no se convierten a zona horaria para evitar cambiar su día.
function fecha(valor) {
    if (!valor) return '—';
    return String(valor).slice(0, 10).split('-').reverse().join('-');
}

export default function ComprobanteDocumentoProveedor() {
    const { proveedor, id } = useParams();
    const [resultado, setResultado] = useState(null);
    const [version, setVersion] = useState(0);
    const [descargando, setDescargando] = useState(false);
    const [errorDescarga, setErrorDescarga] = useState('');
    const [descuentoAbierto, setDescuentoAbierto] = useState(null);
    const clave = `${proveedor}-${id}-${version}`;
    const regreso = `/compras/proveedores/${proveedor}/documentos`;
    useEffect(() => {
        let vigente = true;
        api(`/api/documentos-proveedor/${proveedor}/${id}`)
            .then(documento => {
                if (vigente) setResultado({ clave, documento });
            })
            .catch(error => {
                if (vigente) setResultado({ clave, error });
            });
        return () => {
            vigente = false;
        };
    }, [proveedor, id, version, clave]);

    async function descargarPdf() {
        setDescargando(true);
        setErrorDescarga('');
        try {
            await descargar(`/api/documentos-proveedor/${proveedor}/${id}/pdf`, `comprobante-proveedor-${id}.pdf`);
        }
        catch (errorOperacion) {
            setErrorDescarga(errorOperacion.message);
        }
        finally {
            setDescargando(false);
        }
    }

    if (resultado?.clave !== clave) return <p role="status">Cargando comprobante…</p>;
    if (resultado.error) return <ErrorCarga error={resultado.error} noEncontrado="Documento no encontrado."
        volver={resultado.error.status === 404 ? '/compras/proveedores' : regreso}
        etiqueta={resultado.error.status === 404 ? 'Volver a proveedores' : 'Volver al listado'}
        reintentar={() => setVersion(valorActual => valorActual + 1)} />;

    const documentoGuardado = resultado.documento;
    const esNota = documentoGuardado.tipo_documento === 'nota_credito';
    const esBoleta = documentoGuardado.tipo_documento === 'boleta';
    const tipo = tiposDocumento.find(([valor]) => valor === documentoGuardado.tipo_documento)?.[1] || documentoGuardado.tipo_documento;
    const totales = esNota ? [['Neto de la correcci\u00f3n', documentoGuardado.total_neto], [`IVA (${Number(documentoGuardado.tasa_iva ?? 19)} %)`, documentoGuardado.iva], ['Total a rebajar', documentoGuardado.total]] : [
        [esBoleta ? 'Subtotal bruto (IVA incluido)' : 'Subtotal', documentoGuardado.subtotal],
        ['Descuentos por producto', documentoGuardado.descuento_productos],
        [esBoleta ? 'Bruto tras descuentos por producto' : 'Subtotal tras descuentos por producto', documentoGuardado.neto_productos],
        [documentoGuardado.es_factura_guias ? 'Descuentos generales incluidos en las guías' : `Descuento general (${cantidad.format(documentoGuardado.descuento_general)} %)`, documentoGuardado.importe_descuento_general],
        [documentoGuardado.es_factura_guias ? 'Descuentos por pronto pago incluidos en las guías' : `Descuento por pronto pago (${cantidad.format(documentoGuardado.descuento_pronto_pago)} %)`, documentoGuardado.importe_descuento_pronto_pago],
        ['Total neto', documentoGuardado.total_neto],
        [`IVA ${esBoleta ? 'incluido ' : ''}(${cantidad.format(documentoGuardado.tasa_iva)} %)`, documentoGuardado.iva],
        ['Total final', documentoGuardado.total],
    ];
    return <section className="alpha comprobante-documento">
        <p className="comprobante-regreso"><Link className="boton" to={regreso}><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a documentos</Link></p>
        <header className="encabezado-pagina">
            <div><h1>{tipo} · Folio {documentoGuardado.folio}</h1><p className="comprobante-subtitulo">Comprobante de registro del proveedor</p></div>
        </header>
        <nav className="comprobante-acciones" aria-label="Acciones del comprobante">
            <button type="button" disabled={descargando} onClick={descargarPdf}><i className="bi bi-file-earmark-pdf" aria-hidden="true" /> {descargando ? 'Generando PDF…' : 'Descargar PDF'}</button>
            {!esNota && Number(documentoGuardado.total_pagado || 0) === 0 && <Link className="boton" to={`${regreso}/${id}/editar`}>Editar documento</Link>}
            {documentoGuardado.tipo_documento === 'factura' && Number(documentoGuardado.saldo_pendiente) > 0 && <Link className="boton" to={`${regreso}/${id}/pagos`}>Registrar pago</Link>}
        </nav>
        {errorDescarga && <p role="alert">No se pudo descargar el comprobante: {errorDescarga}</p>}
        <dl className="comprobante-datos">
            <div><dt>Proveedor</dt><dd>{documentoGuardado.razon_social}</dd></div>
            <div><dt>RUT</dt><dd>{documentoGuardado.rut_proveedor}</dd></div>
            <div><dt>Fecha de emisión</dt><dd>{fecha(documentoGuardado.fecha_emision)}</dd></div>
            {documentoGuardado.tipo_documento === 'factura' && <div><dt>Fecha de vencimiento</dt><dd>{fecha(documentoGuardado.fecha_vencimiento)}</dd></div>}
            <div><dt>Fecha de registro</dt><dd>{new Date(documentoGuardado.fecha_ingreso).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</dd></div>
            {documentoGuardado.id_documento_referencia && <div><dt>Factura de referencia</dt><dd><Link className="boton" to={`${regreso}/${documentoGuardado.id_documento_referencia}/comprobante`}>Folio {documentoGuardado.folio_documento_referencia || documentoGuardado.id_documento_referencia}</Link></dd></div>}
        </dl>
        {esBoleta && <p>Pagada: pago incluido al registrar la boleta.</p>}
        {documentoGuardado.tipo_documento === 'guia_despacho' && <p>Importes referenciales. Esta guía no genera deuda.</p>}
        {documentoGuardado.es_factura_guias && <p>Factura de guías: la recepción de materiales se realiza desde las guías asociadas. Los importes incluyen los descuentos aplicados en cada guía; consulta sus comprobantes para ver el desglose.</p>}
        {Boolean(documentoGuardado.guias?.length) && <section className="comprobante-relacionados">
            <h2>Guías de despacho asociadas</h2>
            <ul>{documentoGuardado.guias.map(guia => <li key={guia.id_documento}>
                <Link className="boton" to={`${regreso}/${guia.id_documento}/comprobante`}><i className="bi bi-truck" aria-hidden="true" /> Guía · Folio {guia.folio}<i className="bi bi-arrow-right" aria-hidden="true" /></Link>
            </li>)}</ul>
        </section>}
        {Boolean(documentoGuardado.facturas_relacionadas?.length) && <section className="comprobante-relacionados">
            <h2>Facturas asociadas</h2>
            <ul>{documentoGuardado.facturas_relacionadas.map(facturaRelacionada => <li key={facturaRelacionada.id_documento}>
                <Link className="boton" to={`${regreso}/${facturaRelacionada.id_documento}/comprobante`}><i className="bi bi-receipt" aria-hidden="true" /> Factura · Folio {facturaRelacionada.folio}<i className="bi bi-arrow-right" aria-hidden="true" /></Link>
            </li>)}</ul>
        </section>}
        {!esNota && <div className="alpha-tabla"><table>
            <caption>Detalle de materiales — importes en CLP {esBoleta ? 'con IVA incluido' : 'sin IVA'}</caption>
            <thead><tr><th>Artículo</th><th>Cantidad</th><th>Unidad</th><th>{esBoleta ? 'Costo bruto unitario' : 'Costo neto unitario'}</th><th>{esBoleta ? 'Importe bruto' : 'Importe neto'}</th></tr></thead>
            <tbody>{documentoGuardado.detalles.map(linea => <Fragment key={linea.id_detalle_documento}><tr>
                <td>{linea.articulo}{linea.observaciones && <div className="comprobante-observacion-material"><span>Observaci?n</span><p>{linea.observaciones}</p></div>}</td>
                <td>{cantidad.format(linea.cantidad)}</td><td>{nombreUnidad(linea.unidad_medida)}</td><td>{pesos(esBoleta ? linea.costo_bruto : linea.costo_neto)}</td>
                <td><strong>{pesos(linea.desglose.total_neto)} CLP</strong>
                {linea.desglose.descuentos.length > 0 && <div><button type="button" className="comprobante-enlace-descuentos"
                    aria-expanded={descuentoAbierto === `${proveedor}-${id}-${linea.id_detalle_documento}`} aria-controls={`descuentos-${linea.id_detalle_documento}`}
                    onClick={() => setDescuentoAbierto(descuentoAbierto === `${proveedor}-${id}-${linea.id_detalle_documento}` ? null : `${proveedor}-${id}-${linea.id_detalle_documento}`)}>
                    {descuentoAbierto === `${proveedor}-${id}-${linea.id_detalle_documento}` ? 'Ocultar descuentos' : 'Ver descuentos'}
                </button></div>}</td>
            </tr>
            {descuentoAbierto === `${proveedor}-${id}-${linea.id_detalle_documento}` && <tr id={`descuentos-${linea.id_detalle_documento}`}><td colSpan={5}>
                <dl className="comprobante-descuentos-fila" aria-label={`Descuentos de ${linea.articulo}`}>
                    <div><dt>Subtotal producto</dt><dd>{pesos(linea.desglose.subtotal)} CLP</dd></div>
                    {linea.desglose.descuentos.map(elemento => <div key={elemento.orden}>
                        <dt>Descuento {elemento.orden} ({cantidad.format(elemento.porcentaje)} %)</dt><dd>−{pesos(elemento.importe)} CLP</dd>
                    </div>)}
                    {linea.desglose.descuentos.length > 0 && <div><dt>{esBoleta ? 'Bruto producto' : 'Neto producto'}</dt><dd>{pesos(linea.desglose.total_neto)} CLP</dd></div>}
                </dl>
            </td></tr>}
            </Fragment>)}</tbody>
        </table></div>}
        <div className="comprobante-resumen alpha-resumen-totales">
        <section className="alpha-panel-totales"><h2>Totales del documento</h2>
        <dl className="comprobante-totales alpha-totales">{totales.map(([nombre, valor]) => <div key={nombre}>
            <dt>{nombre}</dt><dd>{pesos(valor)} CLP</dd>
        </div>)}</dl></section>
        {documentoGuardado.saldo_pendiente != null && <section className="alpha-panel-totales"><h2>Estado de pago</h2><dl className="comprobante-totales alpha-totales"><div><dt>Pagado</dt><dd>{pesos(documentoGuardado.total_pagado)} CLP</dd></div>
            {Number(documentoGuardado.total_notas_credito) > 0 && <div><dt>Notas de crédito aplicadas</dt><dd>{pesos(documentoGuardado.total_notas_credito)} CLP</dd></div>}
            <div><dt>Saldo pendiente</dt><dd>{pesos(documentoGuardado.saldo_pendiente)} CLP</dd></div></dl></section>}
        </div>
        {documentoGuardado.observaciones && <section className="alpha-nota-documento"><h2><i className="bi bi-chat-left-text" aria-hidden="true" /> {esNota ? 'Motivo de la nota de crédito' : 'Observaciones'}</h2><p>{documentoGuardado.observaciones}</p></section>}
        <p className="comprobante-subtitulo">Comprobante interno de SIGEF. No reemplaza el documento del proveedor.</p>
    </section>;
}
