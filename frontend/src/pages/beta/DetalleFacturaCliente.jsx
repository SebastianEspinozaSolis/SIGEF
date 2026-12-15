/*
 * Consulta de una factura de cliente, con su desglose, saldo y acciones disponibles.
 * Reúne pagos, notas de crédito y exportación; las correcciones se registran por separado sin reescribir la factura original.
 */

import {useRef,useState} from 'react';
import {Link,useNavigate,useParams} from 'react-router-dom';
import {api,descargar} from '../../api/cliente';
import useRegistro from '../../hooks/useRegistro';
import ErrorCarga from '../../components/ErrorCarga';
import ResumenFacturaCliente from '../../components/ResumenFacturaCliente';
import {pesos,evitarCambioConRueda} from '../../utils/importes';
import '../alpha/alpha.css';

function NuevaNota({documento}){
    const navigate=useNavigate();
    const envio=useRef(false);
    const [formulario,setFormulario]=useState(()=>({folio:'',fecha_emision:new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' }),monto_neto_correccion:'',observaciones:'',id_operacion:crypto.randomUUID()}));
    const [fallo,setFallo]=useState('');
    const [ocupado,setOcupado]=useState(false);
    const cambiar=(campo,valor)=>setFormulario({...formulario,[campo]:valor});
    async function guardar(evento){
        evento.preventDefault();
        if(envio.current)return;
        envio.current=true;
        setOcupado(true);
        setFallo('');
        try{
            const documentoGuardado=await api(`/api/facturas-cliente/${documento.id_documento}/notas-credito`,{method:'POST',body:formulario});
            navigate(`/facturas-clientes/${documentoGuardado.id_documento}`);
        }
        catch(errorOperacion){
            setFallo(errorOperacion.message);
        }finally{
            envio.current=false;
            setOcupado(false);
        }
    }
    const tasa=Number(documento.tasa_iva ?? 19);
    const neto=Number(formulario.monto_neto_correccion || 0),iva=Math.round(neto*tasa/100);
    return <details><summary>Registrar nota de crédito de monto</summary><form onSubmit={guardar}><fieldset disabled={ocupado}>
        <p>Factura original: {documento.folio}. Saldo por cobrar: {pesos(documento.saldo_pendiente)} CLP.</p>
        <div className="alpha-campos"><label>Folio NC *<input required inputMode="numeric" pattern="[1-9][0-9]{0,9}" title="Entre 1 y 10 dígitos, sin ceros iniciales" maxLength={10} value={formulario.folio} onChange={evento=>{
            if(/^[0-9]{0,10}$/.test(evento.target.value))cambiar('folio',evento.target.value);
        }} /></label>
            <label>Fecha de emisión *<input required type="date" value={formulario.fecha_emision} onChange={evento=>cambiar('fecha_emision',evento.target.value)} /></label>
            <label>Rebaja neta (CLP) *<input required type="number" min="1" max="999999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} value={formulario.monto_neto_correccion} onChange={evento=>cambiar('monto_neto_correccion',evento.target.value)} /></label></div>
        <label>Motivo *<input required maxLength={2000} value={formulario.observaciones} onChange={evento=>cambiar('observaciones',evento.target.value)} /></label>
        <p>IVA ({tasa} %): {pesos(iva)} CLP · Total a rebajar: {pesos(neto+iva)} CLP</p>{fallo && <p role="alert">{fallo}</p>}<button>{ocupado?'Guardando…':'Registrar nota de crédito'}</button>
    </fieldset></form></details>;
}
export default function DetalleFacturaCliente(){
    const {id}=useParams();
    const {datos,error,cargando,recargar}=useRegistro(`/api/facturas-cliente/${id}`);
    const [fallo,setFallo]=useState('');
    const [ocupado,setOcupado]=useState(false);
    async function pdf(){
        setOcupado(true);
        setFallo('');
        try{
        await descargar(`/api/facturas-cliente/${id}/pdf`,`documento-cliente-${id}.pdf`);
    }catch(errorOperacion){
        setFallo(errorOperacion.message);
    }finally{
        setOcupado(false);
    }
    }
    if(cargando)return <p role="status">Cargando documento…</p>;
    if(error)return <ErrorCarga error={error} volver="/facturas-clientes" noEncontrado="Documento no encontrado" reintentar={recargar} />;
    if(!datos)return null;
    const nota=datos.tipo_documento==='nota_credito';
    return <section className="alpha">
        <p><Link className="boton" to="/facturas-clientes"><i className="bi bi-arrow-left" aria-hidden="true" /> Volver a facturas de clientes</Link></p>
        <header className="encabezado-pagina"><h1>{nota?'Nota de crédito':'Factura de cliente'} · Folio {datos.folio}</h1></header>
        <nav aria-label="Acciones del documento">
            <button type="button" disabled={ocupado} onClick={pdf}><i className="bi bi-file-earmark-pdf" aria-hidden="true" /> {ocupado ? 'Generando PDF…' : 'Descargar PDF'}</button>
            {!nota && <Link className="boton" to={`/facturas-clientes/${id}/pagos`}>Registrar cobro o ver abonos</Link>}
        </nav>
        {nota && <p>Factura original: <Link className="boton" to={`/facturas-clientes/${datos.id_documento_referencia}`}>{datos.folio_referencia}</Link></p>}
        <ResumenFacturaCliente datos={datos} />{datos.observaciones && <section className="alpha-nota-documento"><h2><i className="bi bi-chat-left-text" aria-hidden="true" /> {nota ? 'Motivo de la nota de crédito' : 'Observaciones'}</h2><p>{datos.observaciones}</p></section>}
        {!!datos.notas?.length && <><h2>Notas de crédito aplicadas</h2><ul>{datos.notas.map(numero=><li key={numero.id_documento}><Link className="boton" to={`/facturas-clientes/${numero.id_documento}`}>Nota de crédito {numero.folio}</Link></li>)}</ul></>}
        {!nota && Number(datos.saldo_pendiente)>0 && <NuevaNota key={id} documento={datos} />}
        {fallo && <p role="alert">{fallo}</p>}<p>Registro interno de SIGEF; no reemplaza la emisión tributaria ante el SII.</p>
    </section>;
}
