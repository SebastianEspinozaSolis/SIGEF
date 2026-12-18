import { cantidadVisible } from '../../utils/movimientos';
/*
 * Recepción física de materiales comprados: muestra lo pendiente de recibir por documento.
 * La confirmación envía las cantidades al backend para actualizar inventario y costos; registrar la factura por sí solo no realiza esta recepción.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/cliente';
import ErrorCarga from '../../components/ErrorCarga';
import { tiposDocumento } from './configuracionFichas';
import { confirmarPrimerMovimiento } from '../../utils/confirmarUnidadArticulo';
import './alpha.css';

// Nombres de presentación; los códigos se conservan en las validaciones y envíos.
const unidadesLegibles = { UN: 'Unidades', M: 'Metros', M2: 'Metros cuadrados', M3: 'Metros cúbicos', KG: 'Kilogramos', L: 'Litros' };

export default function RecepcionesCompra() {
    const { id } = useParams();
    return id ? <Recepcion key={id} id={id} /> : <Listado />;
}
function Listado() {
    const { state } = useLocation();
    const [busquedaActual,setQ]=useState('');
    const [pagina,setPagina]=useState(1);
    const [version,setVersion]=useState(0);
    const [resultado,setResultado]=useState(null);
    const clave=`${busquedaActual}-${pagina}-${version}`;
    useEffect(()=>{
        let vigente=true;
        const timer=setTimeout(()=>api(`/api/recepciones-compra?${new URLSearchParams({q: busquedaActual,pagina})}`)
            .then((datos)=>{
                if(vigente)setResultado({clave,datos});
            })
            .catch((evento)=>{
                if(vigente)setResultado({clave,error:evento.message});
            }),250);
        return ()=>{
            vigente=false;
            clearTimeout(timer);
        };
    },[busquedaActual,pagina,version,clave]);
    return <section className="alpha"><Link className="boton" to="/">Volver al menú</Link><h1>Recepción de compras</h1>
        {state?.recepcionConfirmada && <p role="status">Recepción confirmada. Existencias y PMP actualizados.</p>}
        <label>Buscar por documento, proveedor o RUT<input type="search" maxLength={150} value={busquedaActual} onChange={(evento)=>{
            setQ(evento.target.value);
            setPagina(1);
        }} /></label>
        {resultado?.clave!==clave?<p role="status">Cargando documentos…</p>:resultado.error?<p role="alert">{resultado.error}<button onClick={()=>setVersion(valorActual=>valorActual+1)}>Reintentar</button></p>:<>
            <table><thead><tr><th>Proveedor</th><th>Documento</th><th>Recepción</th><th>Acciones</th></tr></thead>
                <tbody>{resultado.datos.registros.filter(documentoGuardado=>!documentoGuardado.es_factura_guias).map(documentoGuardado=><tr key={documentoGuardado.id_documento}>
                    <td>{documentoGuardado.razon_social} — {documentoGuardado.rut_proveedor}</td><td>{tiposDocumento.find(([valor])=>valor===documentoGuardado.tipo_documento)?.[1]} {documentoGuardado.folio}</td>
                    <td>{documentoGuardado.tiene_pendientes?'Materiales pendientes':'Completa'}</td><td><Link className="boton" to={`/inventario/recepciones-compra/${documentoGuardado.id_documento}`}>{documentoGuardado.tiene_pendientes?'Recepcionar':'Consultar'}</Link></td>
                </tr>)}</tbody></table>
            {!resultado.datos.registros.length&&<p>No hay documentos registrados para recibir.</p>}
            <button disabled={pagina<=1} onClick={()=>setPagina(paginaActual=>paginaActual-1)}>Anterior</button><span>Página {pagina}</span>
            <button disabled={pagina*resultado.datos.limite>=resultado.datos.total} onClick={()=>setPagina(paginaActual=>paginaActual+1)}>Siguiente</button>
        </>}
    </section>;
}
export function Recepcion({id, idArticulo, idLinea, onConfirmado}) {
    const navegar=useNavigate();
    const [doc,setDoc]=useState(null);
    const [error,setError]=useState('');
    const [errorCarga,setErrorCarga]=useState(null);
    const [version,setVersion]=useState(0);
    const [entradas,setEntradas]=useState({});
    const [observaciones,setObservaciones]=useState('');
    const [guardando,setGuardando]=useState(false);
    const [ok,setOk]=useState('');
    const envio=useRef(false);
    const [requiereRevision,setRequiereRevision]=useState(false);
    useEffect(()=>{
        let vigente=true;
        api(`/api/recepciones-compra/${id}`).then(datosRegistro=>{
            if(vigente){
            setDoc(datosRegistro);
            setErrorCarga(null);
        }
        })
            .catch(evento=>{
                if(vigente)setErrorCarga(evento);
            });
        return ()=>{
            vigente=false;
        };
    },[id,version]);
    async function confirmar(evento) {
        evento.preventDefault();
        if (envio.current || requiereRevision) return;
        const solicitud={observaciones,
            lineas:Object.entries(entradas).filter(([,valorActual])=>valorActual.activo).map(([id,campo])=>({id_detalle_documento:Number(id),cantidad:campo.cantidad}))};
        if(!solicitud.lineas.length){
            setError('Selecciona los materiales recibidos');
            return;
        }
        envio.current=true;
        setGuardando(true);
        setError('');
        setOk('');
        let solicitudEnviada=false;
        try {
            const articulos = solicitud.lineas.map(linea => doc.detalles.find(detalle => detalle.id_detalle_documento === linea.id_detalle_documento).id_articulo);
            if (!await confirmarPrimerMovimiento(articulos)) return;
            solicitudEnviada=true;
            const registro=await api(`/api/recepciones-compra/${id}`,{method:'POST',body:solicitud});
            solicitudEnviada=false;
            setDoc(registro.documento);
            setEntradas({});
            setObservaciones('');
            setOk('Recepción confirmada. Existencias y PMP actualizados.');
            onConfirmado?.();
            if (!idArticulo) navegar('/inventario/recepciones-compra',{replace:true,state:{recepcionConfirmada:true}});
        }catch(errorOperacion){
            // Una respuesta perdida no permite saber si el servidor alcanzó a guardar la recepción.
            if (solicitudEnviada && (!errorOperacion.status || errorOperacion.status >= 500 || errorOperacion.status === 408)) {
                setRequiereRevision(true);
                setError('No se pudo confirmar el resultado. Actualiza las recepciones y revisa las cantidades antes de volver a registrar.');
            } else setError(errorOperacion.message);
        }
        finally{
            envio.current=false;
            setGuardando(false);
        }
    }
    async function actualizarRecepciones() {
        if (envio.current) return;
        envio.current=true;
        setGuardando(true);
        try {
            const actualizado=await api(`/api/recepciones-compra/${id}`);
            setDoc(actualizado);
            // Nunca vuelve a enviar las cantidades del intento cuyo resultado quedó incierto.
            setEntradas({});
            setObservaciones('');
            setRequiereRevision(false);
            setError('');
            setOk('Cantidades actualizadas. Revisa lo ya recibido antes de registrar otra entrega.');
        } catch {
            setError('No se pudieron actualizar las recepciones. El envío sigue bloqueado; intenta consultar nuevamente cuando tengas conexión.');
        } finally {
            envio.current=false;
            setGuardando(false);
        }
    }
    return <section className="alpha">{!idArticulo && <><Link className="boton" to="/inventario/recepciones-compra">Volver a compras</Link><h1>Recepcionar materiales</h1></>}
        {errorCarga?<ErrorCarga mostrarVolver={Boolean(idArticulo)} error={errorCarga} noEncontrado="Documento de compra no encontrado."
            volver="/inventario/recepciones-compra" etiqueta="Volver a compras" reintentar={()=>setVersion(valorActual=>valorActual+1)} />:!doc?<p role="status">Cargando…</p>:<>
            <div className="alpha-cardex-articulo"><div><p>RUT {doc.rut_proveedor}</p><h2>{doc.razon_social}</h2></div><strong>{tiposDocumento.find(([valorActual])=>valorActual===doc.tipo_documento)?.[1]} · Folio {doc.folio}</strong></div>
            {doc.es_factura_guias && <p>Esta factura agrupa guías. Confirma las recepciones desde cada guía para conservar sus existencias.</p>}
            <p>Selecciona los materiales que llegaron e indica la cantidad recibida.</p>
            {ok&&<p role="status">{ok}</p>}{error&&<p role="alert">{error}</p>}
            {requiereRevision && <button type="button" disabled={guardando} onClick={actualizarRecepciones}>Actualizar recepciones</button>}
            <form onSubmit={confirmar}><fieldset disabled={guardando||requiereRevision||doc.es_factura_guias||doc.tipo_documento==='nota_credito'}>
                <div className="alpha-tabla"><table><thead><tr><th scope="col">Recibir</th><th scope="col">Material</th><th scope="col">En el documento</th><th scope="col">Ya recibido</th><th scope="col">Por recibir</th><th scope="col">Recibir ahora</th></tr></thead>
                    <tbody>{doc.detalles.filter(linea=>!idArticulo || (String(linea.id_articulo)===String(idArticulo) && String(linea.id_detalle_documento)===String(idLinea))).map(linea=>{
                        const entrada=entradas[linea.id_detalle_documento]||{activo:false,cantidad:''};
                        const disponible=Number(linea.cantidad_pendiente)>0&&linea.activo;
                        return <tr key={linea.id_detalle_documento}><td><input type="checkbox" aria-label={`Recibir ${linea.nombre}`} disabled={!disponible} checked={entrada.activo}
                            onChange={evento=>setEntradas(a=>({...a,[linea.id_detalle_documento]:{...entrada,activo:evento.target.checked,cantidad:entrada.cantidad||String(Number(linea.cantidad_pendiente))}}))} /></td>
                            <td><div className="alpha-recepcion-material">
                                <span className="alpha-recepcion-nombre">{linea.nombre}</span>
                                <div className="alpha-recepcion-referencia"><span>{linea.codigo_interno}</span><span>{unidadesLegibles[linea.unidad_medida] || linea.unidad_medida}</span>{!linea.activo && <span>Inactivo</span>}</div>
                            </div></td>
                            <td>{cantidadVisible(linea.cantidad)}</td><td>{cantidadVisible(linea.cantidad_recibida)}</td>
                            <td><strong>{cantidadVisible(linea.cantidad_pendiente)}</strong>{Number(linea.cantidad_pendiente)===0 && <p>Recepción completa</p>}</td>
                            <td><input type="number" aria-label={`Cantidad recibida de ${linea.nombre}`} disabled={!entrada.activo||!disponible} required={entrada.activo}
                                min={linea.unidad_medida==='UN'?'1':'0.001'} max={linea.cantidad_pendiente} step={linea.unidad_medida==='UN'?'1':'0.001'} value={entrada.cantidad}
                                onChange={evento=>setEntradas(a=>({...a,[linea.id_detalle_documento]:{...entrada,cantidad:evento.target.value}}))}
                                onBlur={evento=>{
                                    // Quita ceros sobrantes en UN sin redondear cantidades fraccionarias inválidas.
                                    if(linea.unidad_medida==='UN' && evento.target.value!=='' && Number.isInteger(Number(evento.target.value))) {
                                        const cantidad=String(Number(evento.target.value));
                                        setEntradas(a=>({...a,[linea.id_detalle_documento]:{...a[linea.id_detalle_documento],cantidad}}));
                                    }
                                }} /></td>
                        </tr>;
                    })}</tbody></table></div>
                <label>Observaciones<textarea maxLength={2000} value={observaciones} onChange={evento=>setObservaciones(evento.target.value)} /></label>
            </fieldset>
                <div className="alpha-documento-acciones"><button type="submit" disabled={guardando||requiereRevision||doc.es_factura_guias||!Object.values(entradas).some(campo=>campo.activo)}>{guardando?'Confirmando…':'Confirmar recepción'}</button></div>
            </form>
        </>}
    </section>;
}
