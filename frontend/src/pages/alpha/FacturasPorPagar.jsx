/* Facturas pendientes de proveedores; reutiliza la consulta de saldos y el registro de abonos. */
import {useState} from 'react';
import {Link} from 'react-router-dom';
import useListado from '../../hooks/useListado';
import ErrorCarga from '../../components/ErrorCarga';
import Paginacion from '../../components/Paginacion';
import {pesos} from '../../utils/importes';
import './alpha.css';
import BotonExcel from '../../components/BotonExcel';

export default function FacturasPorPagar() {
    const [estado,setEstado]=useState('todas');
    const {datos,error,cargando,recargar,q,buscar,pagina,setPagina}=useListado(`/api/pagos-documento/por-pagar?estado=${estado}`);
    return <section className="alpha">
        <Link to="/">Menú principal</Link><h1>Facturas por pagar</h1>
        <p>Facturas de proveedores con saldo pendiente, incluidas las que aún no vencen.</p>
        <div className="alpha-campos">
            <label>Buscar proveedor o folio<input type="search" maxLength={150} value={q} onChange={e=>buscar(e.target.value)} /></label>
            <label>Estado<select value={estado} onChange={e=>{setEstado(e.target.value);setPagina(1);}}>
                <option value="todas">Todas las pendientes</option><option value="vencidas">Vencidas</option>
                <option value="por_vencer">Sin vencer</option><option value="parciales">Parcialmente pagadas o rebajadas</option>
            </select></label>
        </div>
        <BotonExcel ruta={`/api/pagos-documento/por-pagar/excel?${new URLSearchParams({q,estado})}`} nombre="facturas-por-pagar.xlsx" disabled={cargando} />
        {cargando ? <p role="status">Cargando facturas...</p> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos && <>
            <div className="alpha-tabla"><table><caption>Importes en CLP. Primero vencidas y luego próximos vencimientos.</caption>
                <thead><tr>{['Proveedor','Folio','Vencimiento','Estado','Total','Abonos','Notas de crédito','Saldo pendiente','Acciones'].map(t=><th key={t}>{t}</th>)}</tr></thead>
                <tbody>{datos.registros.map(d=><tr key={d.id_documento}>
                    <td>{d.razon_social}</td><td>{d.folio}</td><td>{String(d.fecha_vencimiento).slice(0,10).split('-').reverse().join('-')}</td>
                    <td>{d.vencida?'Vencida':'Sin vencer'}{Number(d.total_pagado)>0 || Number(d.total_notas_credito)>0?' - Parcial':''}</td>
                    <td>{pesos(d.total)}</td><td>{pesos(d.total_pagado)}</td><td>{pesos(d.total_notas_credito)}</td><td><strong>{pesos(d.saldo_pendiente)}</strong></td>
                    <td><Link state={{desdeFacturasPorPagar:true}} to={`/alpha/proveedores/${d.id_proveedor}/documentos/${d.id_documento}/pagos`}>Registrar pago</Link>{' - '}
                        <Link to={`/alpha/proveedores/${d.id_proveedor}/documentos/${d.id_documento}/comprobante`}>Ver comprobante</Link></td>
                </tr>)}</tbody>
            </table></div>
            {!datos.registros.length && <p>No hay facturas con saldo pendiente para estos filtros.</p>}
            <Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} etiqueta="Páginas de facturas por pagar" />
        </>}
    </section>;
}
