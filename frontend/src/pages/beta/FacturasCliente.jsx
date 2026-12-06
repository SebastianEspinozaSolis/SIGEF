import { useSearchParams } from 'react-router-dom';
/*
 * Listado de facturas emitidas a clientes para consultar sus datos y abrir su detalle.
 * La creación utiliza una obra finalizada; los pagos y correcciones se consultan desde el flujo de facturación.
 */

import {Link} from 'react-router-dom';
import {useState} from 'react';
import BotonExcel from '../../components/BotonExcel';
import {pesos} from '../../utils/importes';
import useListado from '../../hooks/useListado';
import Paginacion from '../../components/Paginacion';
import '../alpha/alpha.css';

export default function FacturasCliente(){
    const [parametros, setParametros] = useSearchParams();
    const [estado,setEstado]=useState('todos');
    const cliente = parametros.get('id_cliente') || '';
    const nombreCliente = parametros.get('cliente') || `#${cliente}`;
    const {datos,error,cargando,recargar,q,buscar,pagina,setPagina}=useListado(`/api/facturas-cliente?id_cliente=${encodeURIComponent(cliente)}&estado=${estado}`);
    return <section className="alpha">
        <header className="encabezado-pagina"><h1>Facturas de clientes</h1>
            <Link to={`/beta/facturas-clientes/nuevo${cliente ? `?${new URLSearchParams({id_cliente:cliente,cliente:nombreCliente})}` : ''}`} className="boton-principal"><i className="bi bi-plus-lg" aria-hidden="true" /> Nueva factura</Link>
        </header>
        {cliente && <p>Cliente: <strong>{nombreCliente}</strong> · <button type="button" onClick={() => {
            const nuevos = new URLSearchParams(parametros); nuevos.delete('id_cliente'); nuevos.delete('cliente');
            setPagina(1); setParametros(nuevos);
        }}>Quitar filtro</button></p>}
        <h2>Registros</h2><label>Buscar folio, cliente u obra<input type="search" value={q} onChange={e=>buscar(e.target.value)} /></label>
        <label>Estado de cobranza<select value={estado} onChange={e=>{setEstado(e.target.value);setPagina(1);}}><option value="todos">Todos los documentos</option><option value="pendientes">Facturas con saldo pendiente</option><option value="vencidas">Facturas vencidas con saldo</option><option value="pagadas">Facturas sin deuda</option></select></label>
        <BotonExcel ruta={`/api/facturas-cliente/excel?${new URLSearchParams({q,estado,id_cliente:cliente})}`} nombre="cobranza-clientes.xlsx" disabled={cargando} />
        {cargando && <p role="status">Cargando…</p>}{error && <p role="alert">{error.message} <button onClick={recargar}>Reintentar</button></p>}
        {datos && <><p>{datos.total} registros encontrados</p><div className="alpha-tabla"><table><caption>Facturas y notas de crédito registradas</caption>
            <thead><tr><th>Tipo</th><th>Folio</th><th>Cliente</th><th>Obra</th><th>Vencimiento</th><th>Total (CLP)</th><th>NC (CLP)</th><th>Cobrado (CLP)</th><th>Saldo (CLP)</th><th>Acciones</th></tr></thead>
            <tbody>{datos.registros.map(d=><tr key={d.id_documento}><td>{d.tipo_documento==='factura'?'Factura':'Nota de crédito'}</td><td>{d.folio}</td><td>{d.razon_social}</td><td>{d.nombre_obra}</td><td>{d.fecha_vencimiento?String(d.fecha_vencimiento).slice(0,10):'—'}</td><td>{pesos(d.total)}</td><td>{pesos(d.total_notas_credito)}</td><td>{pesos(d.total_pagado)}</td><td>{pesos(d.saldo_pendiente)}</td><td><Link className="boton" to={`/beta/facturas-clientes/${d.id_documento}`}>Ver comprobante</Link></td></tr>)}</tbody>
        </table></div>{!datos.total && <p>No hay documentos registrados.</p>}<Paginacion pagina={pagina} limite={datos.limite} total={datos.total} setPagina={setPagina} /></>}
    </section>;
}
