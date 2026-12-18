/*
 * Hoja de terreno de una unidad de una tarea contratada: reúne checklist, tiempo y materiales utilizados.
 * Permite guardar avances o completar la hoja. Guarda localmente para sincronizar después, manteniendo separadas las unidades de una misma tarea.
 */

import { hojaActual, identidadMaterial, limiteMaterialHoja } from '../../utils/hojasTerreno';
import { nombreUnidad } from '../../utils/movimientos';
import { fechaSantiago } from '../../utils/fechas';
import { useRef, useState } from 'react';
import useBorrador from '../../hooks/useBorradorGamma';
import { guardarOperacion, corregirHojaRechazada } from '../../utils/gammaOffline';

export default function HojaTarea({ usuarioId, snapshot, operaciones, obra, tarea, numeroUnidad, alGuardar, bloqueado }) {
    const [fechaInicial]=useState(()=>fechaSantiago());
    const fuente=hojaActual(snapshot,operaciones,tarea.id_detalle_presupuesto,numeroUnidad);
    const inicial={id_obra:obra.id_obra,id_detalle_presupuesto:tarea.id_detalle_presupuesto,numero_unidad:numeroUnidad,
        operacion_base:fuente?.id_operacion_offline || null,estado:fuente?.estado || 'Borrador',
        fecha_servicio:fuente?.fecha_servicio ? fechaSantiago(fuente.fecha_servicio) : fechaInicial,
        horas_trabajadas:fuente?.horas_trabajadas || '0',
        respuestas:fuente?.respuestas || (snapshot.items || []).filter(itemChecklist=>itemChecklist.id_tarea===tarea.id_tarea).map(itemChecklist=>({id_item:itemChecklist.id_item,pregunta:itemChecklist.pregunta,estado:'Pendiente',observacion:''})),
        materiales:fuente?.materiales || []};
    const clave=`HOJA:${obra.id_obra}:${tarea.id_detalle_presupuesto}${Number(tarea.cantidad)===1?'':`:${numeroUnidad}`}`;
    const {datos,cambiar,listo,iniciado,error}=useBorrador(usuarioId,clave,inicial);
    const [mensaje,setMensaje]=useState('');
    const [fallo,setFallo]=useState('');
    const [ocupado,setOcupado]=useState(false);
    const envio=useRef(false);
    // Los borradores anteriores y el servidor guardan horas decimales.
    const minutosGuardados=Math.round(Number(datos.horas_trabajadas || 0)*60);
    const horas=datos.horas ?? String(Math.floor(minutosGuardados/60));
    const minutos=datos.minutos ?? String(minutosGuardados%60);
    const completada=datos.estado==='Completada' || fuente?.estado==='Completada';
    const rechazadas=operaciones.filter(operacionLocal=>operacionLocal.tipo==='HOJA' && Number(operacionLocal.datos.id_detalle_presupuesto)===tarea.id_detalle_presupuesto && Number(operacionLocal.datos.numero_unidad ?? 1)===numeroUnidad && operacionLocal.estado==='rechazada');
    function respuesta(indice,campo,valor) {
        cambiar({...datos,respuestas:datos.respuestas.map((registro,i)=>i===indice?{...registro,[campo]:valor}:registro)});
    }
    async function corregir() {
        setFallo('');
        setOcupado(true);
        try {
            const recuperada=await corregirHojaRechazada(usuarioId,tarea.id_detalle_presupuesto,numeroUnidad);
            cambiar(recuperada);
            await alGuardar();
            setMensaje('Hoja recuperada como borrador. Corrige el tiempo y vuelve a completarla.');
        } catch(errorOperacion) {
            setFallo(errorOperacion.message);
        } finally {
            setOcupado(false);
        }
    }
    const asignaciones=(snapshot.asignaciones || []).filter(asignacion=>(snapshot.recepciones || []).some(recepcion=>recepcion.id_recepcion===asignacion.id_recepcion && recepcion.firmada));
    const visibles=[...asignaciones,...(datos.materiales || []).filter(m=>!asignaciones.some(asignacion=>asignacion.id_movimiento_asignacion===m.id_movimiento_asignacion)).map(m=>({...m,...identidadMaterial(snapshot,m.id_movimiento_asignacion),cantidad_disponible:0}))];
    function material(id,valor) {
        const otros=datos.materiales.filter(m=>m.id_movimiento_asignacion!==id);
        cambiar({...datos,materiales:[...otros,{id_movimiento_asignacion:id,cantidad:valor}]});
    }
    function seleccionarMaterial(id,seleccionado) {
        // Solo los materiales marcados se incluyen en el consumo de la hoja.
        cambiar({...datos,materiales:seleccionado
            ? [...datos.materiales,{id_movimiento_asignacion:id,cantidad:''}]
            : datos.materiales.filter(m=>m.id_movimiento_asignacion!==id)});
    }
    async function guardar(evento) {
        evento.preventDefault();
        if(envio.current)return;
        const estado=evento.nativeEvent.submitter?.value==='Completada'?'Completada':'Borrador';
        setFallo('');
        setMensaje('');
        if (datos.fecha_servicio > fechaSantiago()) {
            setFallo('La fecha del servicio no puede ser posterior a hoy.');
            return;
        }
        const tiempo=Number(horas)*60+Number(minutos);
        if(!/^\d{1,3}$/.test(horas) || !/^\d{1,2}$/.test(minutos) || Number(minutos)>59 || (estado==='Completada' && tiempo===0)) {
            setFallo('Revisa el tiempo trabajado: ingresa horas enteras y minutos entre 0 y 59. Para completar la hoja debe ser mayor que cero.');
            return;
        }
        if(estado==='Completada' && datos.respuestas.some(registro=>registro.estado==='Pendiente')) {
            setFallo('Resuelve las comprobaciones antes de completar.');
            return;
        }
        if (obra.sin_materiales && datos.materiales.some(m => Number(m.cantidad) > Number(fuente?.materiales?.find(asignacion => asignacion.id_movimiento_asignacion === m.id_movimiento_asignacion)?.cantidad || 0))) {
            setFallo('La obra está declarada sin materiales. Conserva este borrador y solicita al supervisor actualizar la obra; después descarga los datos.');
            return;
        }
        // Comprueba también al guardar: los límites HTML no sustituyen esta revisión local.
        if (datos.materiales.some(material => Number(material.cantidad) > limiteMaterialHoja(
            snapshot, operaciones, material.id_movimiento_asignacion, tarea.id_detalle_presupuesto, numeroUnidad))) {
            setFallo('El consumo supera el saldo disponible. Revisa los consumos pendientes en Mis materiales.');
            return;
        }
        envio.current=true;
        setOcupado(true);
        try {
            // Solo se envía el formato decimal que ya utiliza el backend.
            const datosEnvio={...datos,numero_unidad:numeroUnidad,horas_trabajadas:(tiempo/60).toFixed(2),estado,respuestas:datos.respuestas.map(({id_item,pregunta,estado,observacion})=>({id_item:id_item ?? null,pregunta,estado,observacion:observacion || ''}))};
            delete datosEnvio.horas;
            delete datosEnvio.minutos;
            const operacion=await guardarOperacion(usuarioId,'HOJA',datosEnvio);
            cambiar({...datos,horas,minutos,horas_trabajadas:datosEnvio.horas_trabajadas,estado,operacion_base:operacion.id_operacion_offline});
            await alGuardar();
            setMensaje(estado==='Completada'?'Hoja completada en este dispositivo. Sincroniza desde Pendientes.':'Avance guardado en este dispositivo. Puedes continuar esta misma hoja.');
        } catch(errorOperacion) {
            setFallo(errorOperacion.message);
        } finally {
            envio.current=false;
            setOcupado(false);
        }
    }
    return <form className="gamma-panel gamma-hoja" onSubmit={guardar}>
        <div className="gamma-fila"><h3>{tarea.descripcion}</h3><span className="gamma-etiqueta">{completada?'Completada':'En curso'}</span></div>
        <p className="gamma-ayuda">Hoja de servicio · Unidad {numeroUnidad} de {Number(tarea.cantidad)}</p>
        {!Array.isArray(snapshot.items) && <p role="alert">Vuelve al inicio y descarga los datos para disponer del checklist por tarea.</p>}
        {error && <p role="alert">{error}</p>}{fallo && <p role="alert">{fallo}</p>}{mensaje && <p role="status">{mensaje}</p>}
        {!!rechazadas.length && <div><p role="alert">Hay un envío rechazado de esta tarea. Puedes recuperar la hoja para corregirla con conexión.</p><button type="button" disabled={!listo || ocupado} onClick={corregir}>Corregir hoja</button></div>}
        <fieldset disabled={!listo || ocupado || completada || !Array.isArray(snapshot.items) || (bloqueado && !iniciado)}>
            <section className="gamma-hoja-seccion"><h3>Tiempo de trabajo</h3>
            <label>Fecha del servicio<input required type="date" max={fechaSantiago()} value={datos.fecha_servicio} onChange={evento=>cambiar({...datos,fecha_servicio:evento.target.value})} /></label>
            <div className="gamma-tiempo-campos"><label>Horas<input required type="number" min="0" max="999" step="1" inputMode="numeric" value={horas} onChange={evento=>cambiar({...datos,horas:evento.target.value,minutos})} /></label>
                <label>Minutos<input required type="number" min="0" max="59" step="1" inputMode="numeric" value={minutos} onChange={evento=>cambiar({...datos,horas,minutos:evento.target.value})} /></label></div>
            </section>
            <section className="gamma-hoja-seccion"><div className="gamma-fila"><h3>Comprobaciones</h3><span className="gamma-ayuda">{datos.respuestas.filter(registro=>registro.estado==='Pendiente').length} pendientes</span></div>
            {datos.respuestas.map((respuestaChecklist,itemChecklist)=><fieldset className="gamma-panel gamma-hoja-comprobacion" key={itemChecklist}>
                {respuestaChecklist.id_item!=null || fuente?.respuestas?.some(a=>a.pregunta===respuestaChecklist.pregunta)
                    ? <legend>{respuestaChecklist.pregunta}</legend>
                    : <label>Nueva comprobación<input required maxLength={255} value={respuestaChecklist.pregunta} onChange={evento=>respuesta(itemChecklist,'pregunta',evento.target.value)} /></label>}
                <div className="gamma-campos"><label>Resultado<select value={respuestaChecklist.estado} onChange={evento=>respuesta(itemChecklist,'estado',evento.target.value)}><option>Pendiente</option><option>Completado</option><option>No aplica</option></select></label>
                <label>{respuestaChecklist.estado==='No aplica'?'Motivo (obligatorio)':'Observaciones (opcional)'}<input required={respuestaChecklist.estado==='No aplica'} maxLength={255} value={respuestaChecklist.observacion || ''} onChange={evento=>respuesta(itemChecklist,'observacion',evento.target.value)} /></label>
                </div>
                {respuestaChecklist.id_item==null && !fuente?.respuestas?.some(a=>a.pregunta===respuestaChecklist.pregunta) && <button type="button" onClick={()=>cambiar({...datos,respuestas:datos.respuestas.filter((_,j)=>itemChecklist!==j)})}>Quitar nueva comprobación</button>}
            </fieldset>)}
            {!datos.respuestas.length && <p>Esta tarea no tiene comprobaciones predeterminadas. Puedes agregar las que correspondan.</p>}
            <div className="gamma-hoja-agregar"><button type="button" disabled={datos.respuestas.length>=200} onClick={()=>cambiar({...datos,respuestas:[...datos.respuestas,{id_item:null,pregunta:'',estado:'Pendiente',observacion:''}]})}><span aria-hidden="true">＋</span> Agregar comprobación</button></div>
            </section>
            <section className="gamma-hoja-seccion"><h3>Materiales utilizados</h3><p className="gamma-ayuda">Marca los materiales usados e indica la cantidad total utilizada en esta tarea.</p>
            {obra.sin_materiales && <p role="status">Esta obra está declarada sin materiales. Para registrar consumos, el supervisor debe actualizarla y debes descargar los datos. Los registros anteriores se conservan.</p>}
            {(obra.sin_materiales ? visibles.filter(asignacion => datos.materiales.some(m => m.id_movimiento_asignacion === asignacion.id_movimiento_asignacion)) : visibles).map(asignacion=>{
                const usado=Number(fuente?.materiales?.find(m=>m.id_movimiento_asignacion===asignacion.id_movimiento_asignacion)?.cantidad || 0);
                const seleccionado=datos.materiales.find(m=>m.id_movimiento_asignacion===asignacion.id_movimiento_asignacion);
                const paso=asignacion.unidad_medida==='UN'?'1':'0.001';
                return <div className="gamma-panel" key={asignacion.id_movimiento_asignacion}>
                    <label className="gamma-material-seleccion"><input type="checkbox" checked={!!seleccionado} disabled={obra.sin_materiales || usado>0}
                        onChange={evento=>seleccionarMaterial(asignacion.id_movimiento_asignacion,evento.target.checked)} />Utilicé {asignacion.nombre}{asignacion.unidad_medida ? ` · ${nombreUnidad(asignacion.unidad_medida)}` : ''}</label>
                    {seleccionado && <label>Cantidad utilizada<input aria-label={`Cantidad utilizada de ${asignacion.nombre}`} type="number" required={!!seleccionado} disabled={obra.sin_materiales || !seleccionado}
                        min={usado || paso} max={limiteMaterialHoja(snapshot,operaciones,asignacion.id_movimiento_asignacion,tarea.id_detalle_presupuesto,numeroUnidad)} step={paso} value={seleccionado?.cantidad ?? ''}
                        onChange={evento=>material(asignacion.id_movimiento_asignacion,evento.target.value)} /></label>}
                </div>;
            })}
            {!obra.sin_materiales && !visibles.length && <p className="gamma-ayuda">No hay materiales de entregas confirmadas disponibles en esta descarga.</p>}
            </section>
            <div className="gamma-hoja-guardar"><p className="gamma-ayuda">Guardar conserva el trabajo en este dispositivo. Sincroniza después para enviarlo a oficina.</p>
                <div className="gamma-acciones"><button type="submit" value="Borrador" disabled={bloqueado}>Guardar avance</button><button type="submit" value="Completada" className="gamma-principal" disabled={bloqueado || datos.respuestas.some(registro=>registro.estado==='Pendiente')}>Completar hoja</button></div></div>
        </fieldset>
    </form>;
}
