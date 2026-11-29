/*
 * Listado de documentos de proveedores: permite buscarlos y acceder a su registro o consulta.
 * El documento comercial y la recepción física de materiales siguen pasos separados.
 */

import { pesos } from '../../utils/importes';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import './alpha.css';

import { tiposDocumento } from './configuracionFichas';
export default function DocumentosProveedor() {
    const { proveedor } = useParams();
    const [pagina, setPagina] = useState(1);
    // La ficha no se vuelve a descargar al cambiar la página de documentos.
    const ficha = useRegistro(`/api/proveedores/${proveedor}`);
    const listado = useRegistro(`/api/documentos-proveedor/${proveedor}?pagina=${pagina}`);
    const cargando = ficha.cargando || listado.cargando;
    const error = ficha.error || listado.error;
    function reintentar() { ficha.recargar(); listado.recargar(); }
    return <section className="alpha">
        <Link to="/alpha/proveedores">Volver a proveedores</Link><h1>Documentos del proveedor</h1>
        {cargando ? <p role="status">Cargando…</p> : error ? <ErrorCarga error={error} noEncontrado="Proveedor no encontrado."
            volver="/alpha/proveedores" etiqueta="Volver a proveedores" reintentar={reintentar} /> : <>
            <Link to={`/alpha/proveedores/${proveedor}/documentos/nuevo`}>Crear documento</Link>
            <h2>{ficha.datos.razon_social} — {ficha.datos.rut_proveedor}</h2>
            <table><thead><tr><th>Fecha de registro</th><th>Tipo</th><th>Número</th><th>Total</th><th>Pagado</th><th>Notas de crédito</th><th>Saldo pendiente</th><th>Estado de pago</th><th>Acciones</th></tr></thead>
                <tbody>{listado.datos.registros.map((d) => <tr key={d.id_documento}>
                    <td>{new Date(d.fecha_ingreso).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</td><td>{tiposDocumento.find(([valor]) => valor === d.tipo_documento)?.[1] || d.tipo_documento}</td>
                    <td>{d.folio}{d.es_factura_guias && <small> · Factura de guías</small>}</td><td>{pesos(d.total)}</td>
                    <td>{d.tipo_documento === 'guia_despacho' ? '—' : d.saldo_pendiente === null ? '—' : pesos(d.total_pagado)}</td><td>{Number(d.total_notas_credito) > 0 ? pesos(d.total_notas_credito) : '—'}</td><td>{d.tipo_documento === 'guia_despacho' ? '—' : pesos(d.saldo_pendiente)}</td><td>{d.tipo_documento === 'boleta' ? 'Pagada (pago incluido)' : d.tipo_documento === 'guia_despacho' ? 'Sin deuda' : d.estado_pago}</td>
                    <td><Link to={`/alpha/proveedores/${proveedor}/documentos/${d.id_documento}/comprobante`}>Ver comprobante</Link>{' · '}
                        {d.tipo_documento !== 'nota_credito' && Number(d.total_pagado) === 0 && <Link to={`/alpha/proveedores/${proveedor}/documentos/${d.id_documento}/editar`}>Editar documento</Link>}
                        {d.tipo_documento === 'factura' && <> · <Link to={`/alpha/proveedores/${proveedor}/documentos/${d.id_documento}/pagos`}>Pagos</Link></>}</td>
                </tr>)}</tbody></table>
            {!listado.datos.registros.length && <p>No hay documentos registrados.</p>}
            <nav aria-label="Páginas de documentos"><button disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>Anterior</button>
                <span>Página {pagina}</span><button disabled={pagina * listado.datos.limite >= listado.datos.total} onClick={() => setPagina((p) => p + 1)}>Siguiente</button></nav>
        </>}
    </section>;
}
