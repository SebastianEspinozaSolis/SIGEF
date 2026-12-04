/*
 * Formulario reutilizable para registrar un movimiento de inventario de un artículo.
 * Los campos cambian según el tipo, como egreso, merma o uso interno. El backend valida y actualiza el stock al confirmar.
 */

import { pesos, evitarCambioConRueda } from '../../utils/importes';
import { useState } from 'react';
import SelectorPaginado from '../../components/SelectorPaginado';
import { api } from '../../api/cliente';
import { useAuth } from '../../context/AuthContext';
import { cantidadVisible, limiteCantidadMovimiento, nombresMovimiento as nombres } from '../../utils/movimientos';
export default function FormularioMovimiento({disponible,tipo,unidad,idArticulo,onConfirmado,justificacionInicial=''}) {
    const {usuario}=useAuth();
    const almacenamiento=`movimiento-${usuario.id_usuario}-${idArticulo}-${tipo}`;
    const [pendiente,setPendiente]=useState(()=>{try{return JSON.parse(sessionStorage.getItem(almacenamiento))||null;}catch{return null;}});
    const [cantidad,setCantidad]=useState('');
    const [costo,setCosto]=useState('');
    // La referencia solo prepara el texto; la cantidad siempre se ingresa manualmente.
    const [justificacion,setJustificacion]=useState(justificacionInicial);
    const [asociarObra,setAsociarObra]=useState(false);
    const [obra,setObra]=useState(null);
    const [receptor,setReceptor]=useState(null);
    const [original,setOriginal]=useState(null);
    const [guardando,setGuardando]=useState(false);
    const [error,setError]=useState('');
    const [errores,setErrores]=useState({});
    const [ok,setOk]=useState('');
    const necesitaOrigen=['REVERSA','DEVOLUCION_PROVEEDOR'].includes(tipo);
    const necesitaReceptor=tipo==='USO_INTERNO';
    const limite=limiteCantidadMovimiento(tipo,disponible,original?.cantidad_disponible);
    const maximo=limite ?? (unidad==='UN'?'999999999':'999999999.999');
    const excedida=limite!==null && cantidad!=='' && Number(cantidad)>limite;
    const avisoCantidad=excedida ? `La cantidad supera el disponible para esta operacion: ${cantidadVisible(limite)} ${unidad}.` : '';
    async function guardar(e) {
        e.preventDefault();
        if (!pendiente && excedida) {setError(avisoCantidad);return;}
        const solicitud=pendiente||{
            id_operacion:crypto.randomUUID(),tipo_movimiento:tipo,cantidad,justificacion,
            ...(tipo==='INGRESO'&&{costo_unitario:costo}),
            ...((tipo==='EGRESO'||(tipo==='MERMA'&&asociarObra))&&{id_obra:obra?.id_obra}),
            ...(necesitaReceptor&&{id_usuario_receptor:receptor?.id_usuario}),
            ...(necesitaOrigen&&tipo!=='REVERSA'&&{id_movimiento_origen:original?.id_movimiento}),
            ...(tipo==='REVERSA'&&{id_movimiento_revertido:original?.id_movimiento}),
        };
        try{sessionStorage.setItem(almacenamiento,JSON.stringify(solicitud));}catch{setError('No se pudo conservar la confirmación en este navegador. Revisa el almacenamiento antes de continuar.');return;}
        setPendiente(solicitud);setGuardando(true);setError('');setErrores({});setOk('');
        try {
            const r=await api(`/api/movimientos/${idArticulo}`,{method:'POST',body:solicitud});
            setPendiente(null);sessionStorage.removeItem(almacenamiento);
            setCantidad('');setCosto('');setJustificacion('');setOriginal(null);
            setOk(r.repetida?'El movimiento ya estaba registrado; no se duplicó.':`${nombres[tipo]} registrado correctamente.`);
            onConfirmado?.();
        }catch(e){setError(e.message);setErrores(e.errores||{});if(e.status>=400&&e.status<500){setPendiente(null);sessionStorage.removeItem(almacenamiento);}}
        finally{setGuardando(false);}
    }
    return <form className="alpha-movimiento" onSubmit={guardar}>
        {ok&&<p role="status">{ok}</p>}{error&&<p role="alert">{error}</p>}
        {pendiente&&<p role="status">Hay una confirmación pendiente de respuesta. Reinténtala antes de registrar otra.</p>}
        <fieldset disabled={guardando||Boolean(pendiente)} className="alpha-campos">
            {tipo==='MERMA'&&<label><span><input type="checkbox" checked={asociarObra} onChange={e=>{setAsociarObra(e.target.checked);setObra(null);}} /> Asociar a una obra (opcional)</span></label>}
            {(tipo==='EGRESO'||(tipo==='MERMA'&&asociarObra))&&<SelectorPaginado ruta={tipo==='EGRESO'?'/api/articulos/obras?para_egreso=true':'/api/articulos/obras'} campoId="id_obra" etiqueta="Obra asociada" valor={obra?.id_obra ?? ''} opcionActual={obra} alCambiar={(_id, registro) => setObra(registro)}
                vacio={tipo==='EGRESO'?'No hay obras en proceso que permitan materiales.':'No hay coincidencias.'}
                nombre={o=>`${o.nombre_obra} — ${o.cliente}`} />}
            {tipo==='EGRESO' && obra?.sin_materiales && <p role="alert">La obra está declarada sin materiales. El supervisor debe modificar esa declaración antes de registrar un egreso.</p>}
            {necesitaReceptor&&<SelectorPaginado ruta="/api/movimientos/receptores?tecnico=true" campoId="id_usuario" etiqueta="Técnico responsable"
                valor={receptor?.id_usuario ?? ''} opcionActual={receptor} alCambiar={(_id, registro) => setReceptor(registro)} nombre={u=>`${u.nombres} ${u.apellidos}`} />}
            {necesitaOrigen&&<SelectorPaginado key={tipo} ruta={`/api/movimientos/${idArticulo}/referencias?tipo=${tipo}`} campoId="id_movimiento"
                etiqueta={tipo==='REVERSA'?'Movimiento a corregir':'Ingreso original del proveedor'} valor={original?.id_movimiento ?? ''} opcionActual={original}
                alCambiar={(_id,m)=>{setOriginal(m);setCantidad(tipo==='REVERSA'&&m?String(Number(m.cantidad_disponible)):'');}}
                nombre={m=>`${nombres[m.tipo_movimiento]} #${m.id_movimiento} — ${cantidadVisible(m.cantidad_disponible)} ${unidad} disponibles${m.receptor_nombres?` — ${m.receptor_nombres} ${m.receptor_apellidos}`:''}${m.proveedor?` — ${m.proveedor} · ${m.documento_folio}`:''}`} />}
            {original&&<p>Original: {cantidadVisible(original.cantidad)} {unidad}. Costo unitario: {pesos(original.costo_unitario)} CLP. Disponible para esta operación: {cantidadVisible(original.cantidad_disponible)} {unidad}.</p>}
            {disponible!=null && <p id="saldo-bodega">Disponible en bodega: <strong>{cantidadVisible(disponible)} {unidad}</strong>.</p>}
            <label>{tipo==='REVERSA'?'Cantidad a revertir':tipo==='AJUSTE'?'Diferencia (positiva o negativa)':'Cantidad'} ({unidad}) *
                <input type="number" min={tipo==='AJUSTE'?(unidad==='UN'?'-999999999':'-999999999.999'):(unidad==='UN'?'1':'0.001')}
                    max={maximo} step={unidad==='UN'?'1':'0.001'} required value={cantidad} onChange={e=>setCantidad(e.target.value)}
                    aria-invalid={excedida || undefined}
                    aria-describedby={[disponible!=null?'saldo-bodega':null,tipo==='REVERSA'?'ayuda-reversa':null,excedida?'error-cantidad':null].filter(Boolean).join(' ') || undefined} />
                {tipo==='REVERSA'&&<span id="ayuda-reversa">Ingresa cuánto quieres revertir. Se aplica el efecto contrario sin borrar el movimiento anterior.</span>}
                {excedida&&<small id="error-cantidad" role="alert">{avisoCantidad}</small>}
                {errores.cantidad&&<small>{errores.cantidad}</small>}
            </label>
            {tipo==='INGRESO'&&<label>Costo neto unitario (sin IVA) *<input type="number" min="0" max="9999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} required value={costo} onChange={e=>setCosto(e.target.value)} /></label>}
            {tipo==='USO_INTERNO'&&<p>Se asigna material al técnico: aumenta el stock comprometido sin disminuir el total.</p>}
            <label>Justificación *<textarea rows={3} maxLength={2000} required value={justificacion} onChange={e=>setJustificacion(e.target.value)} /></label>
            {Object.entries(errores).filter(([campo])=>campo!=='cantidad').map(([campo,mensaje])=><small key={campo}>{mensaje}</small>)}
        </fieldset>
        <button type="submit" disabled={guardando||(tipo==='EGRESO'&&obra?.sin_materiales)||(!pendiente&&((necesitaOrigen&&!original)||(necesitaReceptor&&!receptor)||((tipo==='EGRESO'||(tipo==='MERMA'&&asociarObra))&&!obra)))}>
            {guardando?'Registrando…':pendiente?'Reintentar confirmación':'Registrar movimiento'}
        </button>
    </form>;
}
