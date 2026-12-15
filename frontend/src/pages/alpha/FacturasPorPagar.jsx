/* Facturas pendientes de proveedores; reutiliza la consulta de saldos y el registro de abonos. */
import {Fragment,useState} from 'react';
import {Link} from 'react-router-dom';
import useListado from '../../hooks/useListado';
import ErrorCarga from '../../components/ErrorCarga';
import Paginacion from '../../components/Paginacion';
import {pesos} from '../../utils/importes';
import './alpha.css';
import BotonExcel from '../../components/BotonExcel';

export default function FacturasPorPagar() {
    const [estado,setEstado]=useState('todas');
    const [detalleAbierto,setDetalleAbierto]=useState(null);
    const {datos,error,cargando,recargar,q: busquedaActual,buscar,pagina,setPagina}=useListado(`/api/pagos-documento/por-pagar?estado=${estado}`);
    return <section className="alpha">
        <Link className="boton" to="/">Menú principal</Link><h1>Facturas por pagar</h1>
        <p>Facturas de proveedores con saldo pendiente, incluidas las que aún no vencen.</p>
        <div className="alpha-campos">
            <label>Buscar proveedor o folio<input type="search" maxLength={150} value={busquedaActual} onChange={evento=>buscar(evento.target.value)} /></label>
            <label>Estado<select value={estado} onChange={evento=>{
                setEstado(evento.target.value);
                setPagina(1);
            }}>
                <option value="todas">Todas las pendientes</option><option value="vencidas">Vencidas</option>
                <option value="por_vencer">Sin vencer</option><option value="parciales">Parcialmente pagadas o rebajadas</option>
            </select></label>
        </div>
        <BotonExcel ruta={`/api/pagos-documento/por-pagar/excel?${new URLSearchParams({q: busquedaActual,estado})}`} nombre="facturas-por-pagar.xlsx" disabled={cargando} />
        {cargando ? <p role="status">Cargando facturas...</p> : error ? <ErrorCarga mostrarVolver={false} error={error} volver="/" etiqueta="Volver al inicio" reintentar={recargar} /> : datos && <>
            <div className="alpha-tabla"><table><caption>Importes en CLP. Primero vencidas y luego próximos vencimientos.</caption>
                <thead><tr>{['Proveedor','Factura','Vencimiento','Saldo pendiente (CLP)','Acciones'].map(tareaCatalogo=><th scope="col" key={tareaCatalogo}>{tareaCatalogo}</th>)}</tr></thead>
                <tbody>{datos.registros.map(documentoGuardado=><Fragment key={documentoGuardado.id_documento}><tr>
                    <td><strong>{documentoGuardado.razon_social}</strong></td><td>Folio {documentoGuardado.folio}</td>
                    <td>{documentoGuardado.fecha_vencimiento ? String(documentoGuardado.fecha_vencimiento).slice(0,10).split('-').reverse().join('-') : 'Sin fecha'}
                        <p>{documentoGuardado.vencida?'Vencida':'Sin vencer'}</p></td>
                    <td><strong>{pesos(documentoGuardado.saldo_pendiente)}</strong>
                        {(Number(documentoGuardado.total_pagado)>0 || Number(documentoGuardado.total_notas_credito)>0) && <p>Pago o rebaja parcial</p>}</td>
                    <td><div className="alpha-acciones-ficha"><Link className="boton" state={{desdeFacturasPorPagar:true}} to={`/compras/proveedores/${documentoGuardado.id_proveedor}/documentos/${documentoGuardado.id_documento}/pagos`}>Registrar pago</Link>
                        <Link className="boton" to={`/compras/proveedores/${documentoGuardado.id_proveedor}/documentos/${documentoGuardado.id_documento}/comprobante`}>Ver comprobante</Link>
                        <div className="alpha-acciones-detalle"><button type="button" aria-expanded={detalleAbierto===documentoGuardado.id_documento} aria-controls={`detalle-pago-${documentoGuardado.id_documento}`} onClick={()=>setDetalleAbierto(detalleAbierto===documentoGuardado.id_documento?null:documentoGuardado.id_documento)}>{detalleAbierto===documentoGuardado.id_documento?'Ocultar detalle':'Ver detalle'}</button></div>
                    </div></td>
                </tr>{detalleAbierto===documentoGuardado.id_documento && <tr id={`detalle-pago-${documentoGuardado.id_documento}`}><td colSpan={5}>
                    <dl className="alpha-articulo-detalle">
                        <div><dt>Total de la factura (CLP)</dt><dd>{pesos(documentoGuardado.total)}</dd></div>
                        <div><dt>Abonos registrados (CLP)</dt><dd>{pesos(documentoGuardado.total_pagado)}</dd></div>
                        <div><dt>Notas de crédito aplicadas (CLP)</dt><dd>{pesos(documentoGuardado.total_notas_credito)}</dd></div>
                    </dl>
                </td></tr>}</Fragment>)}</tbody>
            </table></div>
            {!datos.registros.length && <p>No hay facturas con saldo pendiente para estos filtros.</p>}
            <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} etiqueta="Páginas de facturas por pagar" />
        </>}
    </section>;
}
