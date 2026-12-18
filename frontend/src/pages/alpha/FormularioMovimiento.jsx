import { nombreUnidad } from '../../utils/movimientos';
/*
 * Formulario reutilizable para registrar un movimiento de inventario de un artículo.
 * Los campos cambian según el tipo, como egreso, merma o uso interno. El backend valida y actualiza el stock al confirmar.
 */

import { pesos, evitarCambioConRueda } from '../../utils/importes';
import { useRef, useState } from 'react';
import SelectorPaginado from '../../components/SelectorPaginado';
import { api } from '../../api/cliente';
import { useAuth } from '../../context/AuthContext';
import { cantidadVisible, limiteCantidadMovimiento, nombresMovimiento as nombres } from '../../utils/movimientos';
import { confirmarPrimerMovimiento } from '../../utils/confirmarUnidadArticulo';
export default function FormularioMovimiento({disponible,tipo,unidad,idArticulo,onConfirmado,justificacionInicial='',conteo=null}) {
    const {usuario}=useAuth();
    const almacenamiento=`movimiento-${usuario.id_usuario}-${idArticulo}-${tipo}${tipo==='AJUSTE'?`-${conteo?.id_inventario}`:''}`;
    const [pendiente,setPendiente]=useState(()=>{
        try{
        return JSON.parse(sessionStorage.getItem(almacenamiento))||null;
    }catch{
        return null;
    }
    });
    const [cantidad,setCantidad]=useState(()=>tipo==='AJUSTE' && conteo ? String(Number(conteo.diferencia_pendiente)) : '');
    const [costo,setCosto]=useState('');
    // El conteo propone el saldo pendiente; se permite ajustar una parte con su justificación.
    const [justificacion,setJustificacion]=useState(justificacionInicial);
    const [obra,setObra]=useState(null);
    const [receptor,setReceptor]=useState(null);
    const [original,setOriginal]=useState(null);
    const [guardando,setGuardando]=useState(false);
    const [error,setError]=useState('');
    const [errores,setErrores]=useState({});
    const [ok,setOk]=useState('');
    const envio=useRef(false);
    const necesitaOrigen=['REVERSA','DEVOLUCION_PROVEEDOR'].includes(tipo);
    const necesitaReceptor=tipo==='USO_INTERNO';
    const limite=limiteCantidadMovimiento(tipo,disponible,original?.cantidad_disponible);
    const ajuste=tipo==='AJUSTE' && Boolean(conteo);
    const restanteConteo=Number(conteo?.diferencia_pendiente);
    const paso=unidad==='UN'?1:0.001;
    const maximo=ajuste ? restanteConteo<0 ? -paso : restanteConteo : limite ?? (unidad==='UN'?'999999999':'999999999.999');
    const excedida=cantidad!=='' && (ajuste ? Number(cantidad)*restanteConteo<=0 || Math.abs(Number(cantidad))>Math.abs(restanteConteo) : limite!==null && Number(cantidad)>limite);
    const avisoCantidad=excedida ? ajuste ? `Usa el mismo sentido y como máximo la diferencia pendiente: ${cantidadVisible(restanteConteo)} ${nombreUnidad(unidad)}.` : `La cantidad supera el disponible para esta operación: ${cantidadVisible(limite)} ${nombreUnidad(unidad)}.` : '';
    async function guardar(evento) {
        evento.preventDefault();
        if (envio.current) return;
        if (tipo==='AJUSTE' && !conteo) {
            setError('Abre el ajuste desde el último conteo finalizado del artículo.');
            return;
        }
        if (!pendiente && excedida) {
            setError(avisoCantidad);
            return;
        }
        envio.current=true;
        setGuardando(true);
        setError('');
        setErrores({});
        setOk('');
        try {
            if (!pendiente && !await confirmarPrimerMovimiento([idArticulo])) return;
            const solicitud=pendiente||{
                id_operacion:crypto.randomUUID(),tipo_movimiento:tipo,cantidad,justificacion,
                ...(tipo==='AJUSTE'&&{id_inventario:conteo.id_inventario}),
                ...(tipo==='INGRESO'&&{costo_unitario:costo}),
                ...(tipo==='EGRESO'&&{id_obra:obra?.id_obra}),
                ...(necesitaReceptor&&{id_usuario_receptor:receptor?.id_usuario}),
                ...(necesitaOrigen&&tipo!=='REVERSA'&&{id_movimiento_origen:original?.id_movimiento}),
                ...(tipo==='REVERSA'&&{id_movimiento_revertido:original?.id_movimiento}),
            };
            try{
                sessionStorage.setItem(almacenamiento,JSON.stringify(solicitud));
            }catch{
                throw new Error('No se pudo conservar la confirmación en este navegador. Revisa el almacenamiento antes de continuar.');
            }
            setPendiente(solicitud);
            const registro=await api(`/api/movimientos/${idArticulo}`,{method:'POST',body:solicitud});
            setPendiente(null);
            sessionStorage.removeItem(almacenamiento);
            setCantidad('');
            setCosto('');
            setJustificacion('');
            setOriginal(null);
            setOk(registro.repetida?'El movimiento ya estaba registrado; no se duplicó.':`${nombres[tipo]} registrado correctamente.`);
            onConfirmado?.();
        }catch(errorOperacion){
            setError(errorOperacion.message);
            setErrores(errorOperacion.errores||{});
            if(errorOperacion.status>=400&&errorOperacion.status<500){
            setPendiente(null);
            sessionStorage.removeItem(almacenamiento);
        }
        }
        finally{
            envio.current=false;
            setGuardando(false);
        }
    }
    return <form className="alpha-movimiento" onSubmit={guardar}>
        {ok&&<p role="status">{ok}</p>}{error&&<p role="alert">{error}</p>}
        {pendiente&&<p role="status">Hay una confirmación pendiente de respuesta. Reinténtala antes de registrar otra.</p>}
        <fieldset disabled={guardando||Boolean(pendiente)} className="alpha-campos">
            <legend>{nombres[tipo]}</legend>
            {tipo==='MERMA'&&<p>Registra materiales perdidos o dañados en bodega.</p>}
            {tipo==='EGRESO'&&<SelectorPaginado compacto ruta="/api/articulos/obras?para_egreso=true" campoId="id_obra" etiqueta="Obra asociada" valor={obra?.id_obra ?? ''} opcionActual={obra} alCambiar={(_id, registro) => setObra(registro)}
                vacio="No hay obras en proceso que permitan materiales."
                nombre={obraDisponible=>`${obraDisponible.nombre_obra} — ${obraDisponible.cliente}`} />}
            {tipo==='EGRESO' && obra?.sin_materiales && <p role="alert">La obra está declarada sin materiales. El supervisor debe modificar esa declaración antes de registrar un egreso.</p>}
            {necesitaReceptor&&<SelectorPaginado compacto ruta="/api/movimientos/receptores?tecnico=true" campoId="id_usuario" etiqueta="Técnico responsable"
                valor={receptor?.id_usuario ?? ''} opcionActual={receptor} alCambiar={(_id, registro) => setReceptor(registro)} nombre={u=>`${u.nombres} ${u.apellidos}`} />}
            {necesitaOrigen&&<SelectorPaginado compacto key={tipo} ruta={`/api/movimientos/${idArticulo}/referencias?tipo=${tipo}`} campoId="id_movimiento"
                etiqueta={tipo==='REVERSA'?'Movimiento a corregir':'Ingreso original del proveedor'} valor={original?.id_movimiento ?? ''} opcionActual={original}
                alCambiar={(_id,material)=>{
                    setOriginal(material);
                    setCantidad(tipo==='REVERSA'&&material?String(Number(material.cantidad_disponible)):'');
                }}
                nombre={material=>`${nombres[material.tipo_movimiento]} #${material.id_movimiento} — ${cantidadVisible(material.cantidad_disponible)} ${nombreUnidad(unidad)} disponibles${material.receptor_nombres?` — ${material.receptor_nombres} ${material.receptor_apellidos}`:''}${material.proveedor?` — ${material.proveedor} · ${material.documento_folio}`:''}`} />}
            {original&&<dl className="alpha-movimiento-respaldo"><div><dt>Cantidad original</dt><dd>{cantidadVisible(original.cantidad)} {nombreUnidad(unidad)}</dd></div><div><dt>Costo unitario</dt><dd>{pesos(original.costo_unitario)} CLP</dd></div><div><dt>Disponible para esta operación</dt><dd>{cantidadVisible(original.cantidad_disponible)} {nombreUnidad(unidad)}</dd></div></dl>}
            {disponible!=null && <p className="alpha-movimiento-saldo" id="saldo-bodega">Disponible en bodega <strong>{cantidadVisible(disponible)} {nombreUnidad(unidad)}</strong></p>}
            <label>{tipo==='REVERSA'?'Cantidad a revertir':tipo==='AJUSTE'?'Diferencia (positiva o negativa)':'Cantidad'} ({nombreUnidad(unidad)}) *
                <input type="number" min={ajuste ? restanteConteo<0 ? restanteConteo : paso : (unidad==='UN'?'1':'0.001')}
                    max={maximo} step={unidad==='UN'?'1':'0.001'} required value={cantidad} onChange={evento=>setCantidad(evento.target.value)}
                    aria-invalid={excedida || undefined}
                    aria-describedby={[disponible!=null?'saldo-bodega':null,tipo==='REVERSA'?'ayuda-reversa':null,excedida?'error-cantidad':null].filter(Boolean).join(' ') || undefined} />
                {tipo==='REVERSA'&&<span id="ayuda-reversa">Ingresa cuánto quieres revertir. Se aplica el efecto contrario sin borrar el movimiento anterior.</span>}
                {ajuste&&<span>Puedes registrar una parte de la diferencia y justificar cada ajuste por separado.</span>}
                {excedida&&<small id="error-cantidad" role="alert">{avisoCantidad}</small>}
                {errores.cantidad&&<small>{errores.cantidad}</small>}
            </label>
            {tipo==='INGRESO'&&<label>Costo neto unitario (sin IVA) *<input type="number" min="0" max="9999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} required value={costo} onChange={evento=>setCosto(evento.target.value)} /></label>}
            {tipo==='USO_INTERNO'&&<p>Se asigna material al técnico: aumenta el stock comprometido sin disminuir el total.</p>}
            <label className="alpha-ejecutivos">Justificación *<textarea rows={3} maxLength={2000} required value={justificacion} onChange={evento=>setJustificacion(evento.target.value)} /></label>
            {Object.entries(errores).filter(([campo])=>campo!=='cantidad').map(([campo,mensaje])=><small key={campo}>{mensaje}</small>)}
        </fieldset>
        <button type="submit" disabled={guardando||(tipo==='EGRESO'&&obra?.sin_materiales)||(!pendiente&&((necesitaOrigen&&!original)||(necesitaReceptor&&!receptor)||(tipo==='EGRESO'&&!obra)))}>
            {guardando?'Registrando…':pendiente?'Reintentar confirmación':'Registrar movimiento'}
        </button>
    </form>;
}
