import { cantidadVisible } from '../../utils/movimientos';
/*
 * Recepción física de materiales comprados: muestra lo pendiente de recibir por documento.
 * La confirmación envía las cantidades al backend para actualizar inventario y costos; registrar la factura por sí solo no realiza esta recepción.
 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import ErrorCarga from '../../components/ErrorCarga';
import { tiposDocumento } from './configuracionFichas';
import './alpha.css';

// Nombres de presentación; los códigos se conservan en las validaciones y envíos.
const unidadesLegibles = { UN: 'Unidades', M: 'Metros', M2: 'Metros cuadrados', M3: 'Metros cúbicos', KG: 'Kilogramos', L: 'Litros' };

export default function RecepcionesCompra() {
    const { id } = useParams();
    return id ? <Recepcion key={id} id={id} /> : <Listado />;
}
function Listado() {
    const [q,setQ]=useState('');
    const [pagina,setPagina]=useState(1);
    const [version,setVersion]=useState(0);
    const [resultado,setResultado]=useState(null);
    const clave=`${q}-${pagina}-${version}`;
    useEffect(()=>{
        let vigente=true;
        const timer=setTimeout(()=>api(`/api/recepciones-compra?${new URLSearchParams({q,pagina})}`)
            .then((datos)=>{if(vigente)setResultado({clave,datos});})
            .catch((e)=>{if(vigente)setResultado({clave,error:e.message});}),250);
        return ()=>{vigente=false;clearTimeout(timer);};
    },[q,pagina,version,clave]);
    return <section className="alpha"><Link className="boton" to="/">Volver al menú</Link><h1>Recepción de compras</h1>
        <label>Buscar por documento, proveedor o RUT<input type="search" maxLength={150} value={q} onChange={(e)=>{setQ(e.target.value);setPagina(1);}} /></label>
        {resultado?.clave!==clave?<p role="status">Cargando documentos…</p>:resultado.error?<p role="alert">{resultado.error}<button onClick={()=>setVersion(v=>v+1)}>Reintentar</button></p>:<>
            <table><thead><tr><th>Proveedor</th><th>Documento</th><th>Recepción</th><th>Acciones</th></tr></thead>
                <tbody>{resultado.datos.registros.filter(d=>!d.es_factura_guias).map(d=><tr key={d.id_documento}>
                    <td>{d.razon_social} — {d.rut_proveedor}</td><td>{tiposDocumento.find(([valor])=>valor===d.tipo_documento)?.[1]} {d.folio}</td>
                    <td>{d.tiene_pendientes?'Materiales pendientes':'Completa'}</td><td><Link className="boton" to={`/inventario/recepciones-compra/${d.id_documento}`}>{d.tiene_pendientes?'Recepcionar':'Consultar'}</Link></td>
                </tr>)}</tbody></table>
            {!resultado.datos.registros.length&&<p>No hay documentos registrados para recibir.</p>}
            <button disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</button><span>Página {pagina}</span>
            <button disabled={pagina*resultado.datos.limite>=resultado.datos.total} onClick={()=>setPagina(p=>p+1)}>Siguiente</button>
        </>}
    </section>;
}
export function Recepcion({id, idArticulo, idLinea, onConfirmado}) {
    const [doc,setDoc]=useState(null);
    const [error,setError]=useState('');
    const [errorCarga,setErrorCarga]=useState(null);
    const [version,setVersion]=useState(0);
    const [entradas,setEntradas]=useState({});
    const [observaciones,setObservaciones]=useState('');
    const [guardando,setGuardando]=useState(false);
    const [ok,setOk]=useState('');
    useEffect(()=>{
        let vigente=true;
        api(`/api/recepciones-compra/${id}`).then(d=>{if(vigente){setDoc(d);setErrorCarga(null);}})
            .catch(e=>{if(vigente)setErrorCarga(e);});
        return ()=>{vigente=false;};
    },[id,version]);
    async function confirmar(e) {
        e.preventDefault();
        const solicitud={observaciones,
            lineas:Object.entries(entradas).filter(([,v])=>v.activo).map(([id,c])=>({id_detalle_documento:Number(id),cantidad:c.cantidad}))};
        if(!solicitud.lineas.length){setError('Selecciona los materiales recibidos');return;}
        setGuardando(true);setError('');setOk('');
        try {
            const r=await api(`/api/recepciones-compra/${id}`,{method:'POST',body:solicitud});
            setDoc(r.documento);setEntradas({});setObservaciones('');
            setOk('Recepción confirmada. Existencias y PMP actualizados.');
            onConfirmado?.();
        }catch(e){setError(e.message);setVersion(v=>v+1);}
        finally{setGuardando(false);}
    }
    return <section className="alpha">{!idArticulo && <><Link className="boton" to="/inventario/recepciones-compra">Volver a compras</Link><h1>Recepcionar materiales</h1></>}
        {errorCarga?<ErrorCarga mostrarVolver={Boolean(idArticulo)} error={errorCarga} noEncontrado="Documento de compra no encontrado."
            volver="/inventario/recepciones-compra" etiqueta="Volver a compras" reintentar={()=>setVersion(v=>v+1)} />:!doc?<p role="status">Cargando…</p>:<>
            <div className="alpha-cardex-articulo"><div><p>RUT {doc.rut_proveedor}</p><h2>{doc.razon_social}</h2></div><strong>{tiposDocumento.find(([v])=>v===doc.tipo_documento)?.[1]} · Folio {doc.folio}</strong></div>
            {doc.es_factura_guias && <p>Esta factura agrupa guías. Confirma las recepciones desde cada guía para conservar sus existencias.</p>}
            <p>Selecciona los materiales que llegaron e indica la cantidad recibida.</p>
            {ok&&<p role="status">{ok}</p>}{error&&<p role="alert">{error}</p>}
            <form onSubmit={confirmar}><fieldset disabled={guardando||doc.es_factura_guias||doc.tipo_documento==='nota_credito'}>
                <div className="alpha-tabla"><table><thead><tr><th scope="col">Recibir</th><th scope="col">Material</th><th scope="col">En el documento</th><th scope="col">Ya recibido</th><th scope="col">Por recibir</th><th scope="col">Recibir ahora</th></tr></thead>
                    <tbody>{doc.detalles.filter(l=>!idArticulo || (String(l.id_articulo)===String(idArticulo) && String(l.id_detalle_documento)===String(idLinea))).map(l=>{
                        const entrada=entradas[l.id_detalle_documento]||{activo:false,cantidad:''};
                        const disponible=Number(l.cantidad_pendiente)>0&&l.activo;
                        return <tr key={l.id_detalle_documento}><td><input type="checkbox" aria-label={`Recibir ${l.nombre}`} disabled={!disponible} checked={entrada.activo}
                            onChange={e=>setEntradas(a=>({...a,[l.id_detalle_documento]:{...entrada,activo:e.target.checked,cantidad:entrada.cantidad||String(Number(l.cantidad_pendiente))}}))} /></td>
                            <td><div className="alpha-recepcion-material">
                                <span className="alpha-recepcion-nombre">{l.nombre}</span>
                                <div className="alpha-recepcion-referencia"><span>{l.codigo_interno}</span><span>{unidadesLegibles[l.unidad_medida] || l.unidad_medida}</span>{!l.activo && <span>Inactivo</span>}</div>
                            </div></td>
                            <td>{cantidadVisible(l.cantidad)}</td><td>{cantidadVisible(l.cantidad_recibida)}</td>
                            <td><strong>{cantidadVisible(l.cantidad_pendiente)}</strong>{Number(l.cantidad_pendiente)===0 && <p>Recepción completa</p>}</td>
                            <td><input type="number" aria-label={`Cantidad recibida de ${l.nombre}`} disabled={!entrada.activo||!disponible} required={entrada.activo}
                                min={l.unidad_medida==='UN'?'1':'0.001'} max={l.cantidad_pendiente} step={l.unidad_medida==='UN'?'1':'0.001'} value={entrada.cantidad}
                                onChange={e=>setEntradas(a=>({...a,[l.id_detalle_documento]:{...entrada,cantidad:e.target.value}}))}
                                onBlur={e=>{
                                    // Quita ceros sobrantes en UN sin redondear cantidades fraccionarias inválidas.
                                    if(l.unidad_medida==='UN' && e.target.value!=='' && Number.isInteger(Number(e.target.value))) {
                                        const cantidad=String(Number(e.target.value));
                                        setEntradas(a=>({...a,[l.id_detalle_documento]:{...a[l.id_detalle_documento],cantidad}}));
                                    }
                                }} /></td>
                        </tr>;
                    })}</tbody></table></div>
                <label>Observaciones<textarea maxLength={2000} value={observaciones} onChange={e=>setObservaciones(e.target.value)} /></label>
            </fieldset>
                <div className="alpha-documento-acciones"><button type="submit" disabled={guardando||doc.es_factura_guias||!Object.values(entradas).some(c=>c.activo)}>{guardando?'Confirmando…':'Confirmar recepción'}</button></div>
            </form>
        </>}
    </section>;
}
