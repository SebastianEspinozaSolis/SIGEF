import { cantidadVisible } from '../../utils/movimientos';
/*
 * Portal de terreno: organiza mis obras, recepciones, pendientes y navegación del técnico.
 * Descarga datos para trabajar sin conexión y permite sincronizar los registros pendientes. Conserva los avisos de guardado y los errores para evitar pérdida de trabajo.
 */

import useBorrador from '../../hooks/useBorradorGamma';
import HojaTarea from './HojaTarea';
import { hojaActual, unidadesObra, misMateriales, identidadMaterial } from '../../utils/hojasTerreno';
import { fechaSantiago } from '../../utils/fechas';
import { pesos, evitarCambioConRueda } from '../../utils/importes';
import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useParams, useLocation, useNavigate } from 'react-router-dom';
import logo from '../../assets/logo-fyag.png';
import InstalarGamma from './InstalarGamma';
import { useAuth } from '../../context/AuthContext';
import { leerDescarga, descargarDatos, guardarOperacion, listarOperaciones, sincronizarPendientes, corregirCierreRechazado } from '../../utils/gammaOffline';
import Firma from './Firma';
import ResumenTrabajo from '../../components/ResumenTrabajo';
import './gamma.css';
import ContinuidadGamma, { AlmacenamientoGamma } from './ContinuidadGamma';
import { estadoCola } from '../../utils/continuidadGamma';

const fechaHoy = () => fechaSantiago();
const errorTexto = error => error?.message || error?.mensaje || 'No se pudo completar la operación.';
const obraNombre = obra => obra.nombre_obra || `Obra ${obra.id_obra}`;

function FormularioTerreno({ usuarioId, snapshot, tipo, operaciones, alGuardar, bloqueado, idObra = '' }) {
    const esCierre = tipo === 'CIERRE';
    const inicial = esCierre
        ? { id_obra: idObra, fecha_servicio: fechaHoy(), horas_trabajadas: '0', respuestas: {}, materiales: {}, firma_conformidad: '' }
        : { id_recepcion: '', firma: '' };
    const { datos, cambiar, listo, iniciado, error, limpiar } = useBorrador(usuarioId, `${tipo}${idObra ? `:${idObra}` : ''}`, inicial);
    const [mensaje, setMensaje] = useState('');
    const [fallo, setFallo] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [guardado, setGuardado] = useState(false);
    const [estadoFirma, setEstadoFirma] = useState({ procesando: false, error: '' });
    const obra = snapshot.obras.find(item => String(item.id_obra) === String(datos.id_obra));
    const resumenHojas=tipo==='CIERRE' ? unidadesObra(obra).map(unidadContratada=>{
        const hoja=hojaActual(snapshot,operaciones,unidadContratada.id_detalle_presupuesto,unidadContratada.numero_unidad);
        return {id_detalle_presupuesto:unidadContratada.id_detalle_presupuesto,numero_unidad:unidadContratada.numero_unidad,cantidad_contratada:unidadContratada.cantidad,descripcion:unidadContratada.descripcion,
            estado:hoja?.estado || 'Sin iniciar',horas_trabajadas:hoja?.horas_trabajadas || '0',
            materiales:(hoja?.materiales || []).map(material=>{
                return {...material,...identidadMaterial(snapshot,material.id_movimiento_asignacion)};
            }).filter(material=>Number(material.cantidad)>0)};
    }) : [];
    const recepciones = snapshot.recepciones || [];
    const disponibles = snapshot.obras.filter(item => item.estado === 'En proceso');
    const editar = (campo, valor) => cambiar({ ...datos, [campo]: valor });
    const recepcionesEnCola = new Set(operaciones.filter(item => item.tipo === 'FIRMA_RECEPCION' && item.estado !== 'rechazada').map(item => String(item.datos.id_recepcion)));
    const recepcionesPendientes = recepciones.filter(item => !item.firmada && !recepcionesEnCola.has(String(item.id_recepcion)));
    const recepcion = recepciones.find(item => String(item.id_recepcion) === String(datos.id_recepcion));

    async function guardar(evento) {
        evento.preventDefault();
        setOcupado(true);
        setFallo('');
        try {
            if (estadoFirma.procesando || estadoFirma.error) throw new Error(estadoFirma.error || 'Espera a que termine de guardarse la firma.');
            if (tipo !== 'FIRMA_RECEPCION' && obra?.estado !== 'En proceso') throw new Error('Selecciona una obra en proceso.');
            if (tipo === 'FIRMA_RECEPCION' && (!datos.firma || !recepcion || recepcion.firmada || recepcionesEnCola.has(String(datos.id_recepcion)))) throw new Error('Selecciona una recepción pendiente y captura su firma.');
            if (tipo === 'CIERRE' && operaciones.some(item => item.tipo === 'CIERRE' && !['enviada', 'sustituida'].includes(item.estado) && String(item.datos.id_obra) === String(datos.id_obra))) throw new Error('Ya hay un cierre pendiente para esta obra. Revisa Pendientes antes de crear otro.');
            const firmaConformidad = datos.firma_conformidad || datos.firma_cliente_base64 || '';
            if (tipo === 'CIERRE' && !firmaConformidad) throw new Error('Captura la firma de conformidad del cliente para finalizar.');
            // Conserva trabajo adicional de borradores de cierre anteriores.
            const trabajoAnterior = tipo === 'CIERRE' && (Number(datos.horas_trabajadas)>0 || Object.keys(datos.materiales || {}).length || Object.keys(datos.respuestas || {}).length);
            const datosEnvio = esCierre && !trabajoAnterior ? { id_obra:Number(datos.id_obra), firma_conformidad:firmaConformidad } : esCierre ? {
                id_obra: Number(datos.id_obra), fecha_servicio: datos.fecha_servicio, horas_trabajadas: Number(datos.horas_trabajadas),
                firma_cliente_base64:firmaConformidad,
                respuestas: Object.entries(datos.respuestas || {}).map(([id,valor])=>({id_item:Number(id),valor_respuesta:valor})),
                materiales: Object.entries(datos.materiales).filter(([, cantidad]) => Number(cantidad) > 0).map(([id, cantidad]) => ({ id_movimiento_asignacion: Number(id), cantidad: Number(cantidad) })),
            } : { id_recepcion: Number(datos.id_recepcion), firma: datos.firma };
            await guardarOperacion(usuarioId, tipo, datosEnvio);
            setGuardado(true);
            setMensaje('Operación guardada en este dispositivo. Revisa Pendientes para enviarla.');
            await limpiar();
            await alGuardar();
        } catch (errorOperacion) {
            setFallo(errorTexto(errorOperacion));
        }
        finally {
            setOcupado(false);
        }
    }

    return <form className="gamma-panel" onSubmit={guardar}>
        <h2>{esCierre ? 'Enviar trabajo a revisión' : 'Recepción de materiales'}</h2>
        <p className="gamma-ayuda">{esCierre ? 'El borrador se conserva en este dispositivo. Guardar prepara el envío; sincroniza cuando tengas conexión.' : 'Revisa los materiales entregados por bodega y firma para confirmar su recepción.'}</p>
        {error ? <p role="alert">{error}</p> : null}
        {fallo ? <p role="alert">{fallo}</p> : null}
        {mensaje ? <p role="status">{mensaje}</p> : null}
        <fieldset disabled={!listo || ocupado || guardado || (bloqueado && !iniciado)}>
            {tipo === 'FIRMA_RECEPCION' ? <>
                <p className="gamma-recepciones-cantidad">{recepcionesPendientes.length ? `${recepcionesPendientes.length} entregas pendientes de firma` : 'No hay entregas pendientes de firma en esta descarga.'}</p>
                {recepcionesPendientes.length > 0 && <>
                <label>Entrega pendiente<select required value={datos.id_recepcion} onChange={evento => cambiar({ ...datos, id_recepcion: evento.target.value, firma: '' })}>
                    <option value="">Selecciona una entrega</option>
                    {recepcionesPendientes.map(item => <option key={item.id_recepcion} value={item.id_recepcion}>Recepción #{item.id_recepcion}{item.movimientos?.[0]?.tipo_movimiento==='EGRESO'?` · ${item.movimientos[0].nombre_obra || `Obra #${item.movimientos[0].id_obra}`}`:' · Uso interno'}</option>)}
                </select></label>
                {recepcion && <>
                <section className="gamma-recepcion-detalle" aria-label="Materiales de la entrega">
                    <div className="gamma-fila"><h3>Entrega #{recepcion.id_recepcion}</h3><span className="gamma-etiqueta">Por confirmar</span></div>
                    <ul className="gamma-recepcion-materiales">{(recepcion.movimientos || []).map((item, indice) => <li key={item.id_movimiento || indice}>
                        <div><strong>{item.nombre}</strong><span className="gamma-ayuda">{item.tipo_movimiento === 'EGRESO' ? item.nombre_obra || `Obra #${item.id_obra}` : 'Uso interno'}</span></div>
                        <strong>{cantidadVisible(item.cantidad ?? item.cantidad_disponible)} {({UN:'unidades',M:'metros',M2:'m²',M3:'m³',KG:'kilogramos',L:'litros'})[item.unidad_medida] || item.unidad_medida}</strong>
                    </li>)}</ul>
                </section>
                {recepcion.movimientos?.some(item=>item.tipo_movimiento==='EGRESO') && <p className="gamma-ayuda">Estos materiales ya están asociados a la obra. La firma confirma la recepción; no debes registrar otro consumo.</p>}
                <Firma label="Firma de recepción del técnico" value={datos.firma} onChange={valor => editar('firma', valor)} onEstadoChange={setEstadoFirma} disabled={!listo || ocupado || guardado || (bloqueado && !iniciado)} />
                <p className="gamma-ayuda">La firma se guarda en este dispositivo. Sincroniza para enviarla a bodega.</p>
                </>}
                </>}
            </> : <>
                {!idObra && <label>Obra en proceso<select required value={datos.id_obra} onChange={evento => cambiar({ ...datos, id_obra: evento.target.value, respuestas: {}, materiales: {} })}>
                    <option value="">Selecciona una obra</option>
                    {disponibles.map(item => <option key={item.id_obra} value={item.id_obra}>{obraNombre(item)}</option>)}
                </select></label>}
                {datos.id_obra && !obra ? <p role="alert">La obra del borrador ya no está en la descarga. Selecciona una obra disponible.</p> : null}
                {obra ? <p>Cliente: {obra.razon_social || obra.nombre_cliente || 'Según obra asignada'}</p> : null}
                    {tipo === 'CIERRE' && obra && <ResumenTrabajo hojas={resumenHojas} />}
                    {tipo === 'CIERRE' && <p className="gamma-ayuda">El cliente firma para confirmar su conformidad con el trabajo realizado.</p>}
                    {tipo === 'CIERRE' && <Firma label="Firma de conformidad del cliente" value={datos.firma_conformidad || datos.firma_cliente_base64 || ''} onChange={valor => cambiar({ ...datos, firma_conformidad:valor, firma_cliente_base64:'' })} onEstadoChange={setEstadoFirma} disabled={!listo || ocupado || guardado || (bloqueado && !iniciado)} />}
            </>}
            {(esCierre || (recepcion && recepcionesPendientes.length > 0)) && <button type="submit" className="gamma-principal" disabled={bloqueado || estadoFirma.procesando || Boolean(estadoFirma.error)}>{ocupado ? 'Guardando…' : esCierre ? 'Guardar para sincronizar' : 'Guardar confirmación de recepción'}</button>}
        </fieldset>
        {guardado ? <button type="button" onClick={() => {
            setGuardado(false);
            setMensaje('');
        }}>Crear otro registro</button> : null}
    </form>;
}

function Pendientes({ envios, snapshot, pendientes, ocupado, online, ejecutar, corregirCierre }) {
    const tarjeta = item => {
        const tarea = (snapshot?.obras || []).flatMap(operacionLocal => operacionLocal.tareas || []).find(tareaCatalogo => Number(tareaCatalogo.id_detalle_presupuesto) === Number(item.datos.id_detalle_presupuesto));
        const errores = item.versiones.filter(valorActual => valorActual.error);
        return <article className="gamma-panel gamma-envio" key={item.id_operacion_offline}>
            <div className="gamma-fila"><h3>{item.tipo === 'CIERRE' ? 'Entrega del trabajo' : item.tipo === 'HOJA' ? tarea?.descripcion || 'Hoja de servicio' : item.tipo === 'PRESUPUESTO' ? 'Presupuesto' : 'Firma de recepción'}</h3>
                <span className="gamma-etiqueta">{({ pendiente: 'Por enviar', rechazada: 'Rechazado', enviada: 'Recibido en oficina' })[item.estado] || item.estado}</span></div>
            <p>{item.datos.id_obra ? obraNombre(snapshot?.obras.find(operacionLocal => operacionLocal.id_obra === Number(item.datos.id_obra)) || { id_obra: item.datos.id_obra }) : `Recepción #${item.datos.id_recepcion}`}</p>
            {item.tipo === 'HOJA' && <p className="gamma-ayuda">Unidad {item.datos.numero_unidad ?? 'sin indicar'} · {item.datos.estado === 'Borrador' ? 'En curso' : item.datos.estado || 'Borrador'}</p>}
            {errores.length > 0 && <details className="gamma-envio-errores" open={item.estado === 'rechazada'}><summary>{item.estado === 'rechazada' ? 'Motivo del rechazo' : 'Avisos de envíos anteriores'}</summary>
                {errores.map(valorActual => <p key={valorActual.id_operacion_offline}>{typeof valorActual.error === 'string' ? valorActual.error : valorActual.error.mensaje || 'No se pudo enviar el registro.'}</p>)}
            </details>}
            {item.tipo === 'HOJA' && item.versiones.some(versionEnvio => versionEnvio.estado === 'rechazada') && <Link className="gamma-volver" to={`/terreno/obras/${item.datos.id_obra}/tareas/${item.datos.id_detalle_presupuesto}/unidades/${item.datos.numero_unidad ?? 1}`}>Revisar y corregir hoja</Link>}
            {item.tipo === 'CIERRE' && item.estado === 'rechazada' && <button type="button" className="gamma-volver" disabled={ocupado || !online} onClick={() => corregirCierre(item.datos.id_obra)}>Corregir cierre</button>}
        </article>;
    };
    const porEnviar = envios.filter(item => item.versiones.some(versionEnvio => versionEnvio.estado === 'pendiente'));
    const rechazados = envios.filter(item => !porEnviar.includes(item) && item.estado === 'rechazada');
    const restantes = envios.filter(item => !porEnviar.includes(item) && !rechazados.includes(item));
    return <section><h2>Pendientes y envíos</h2>
        <section className="gamma-panel"><div className="gamma-fila"><strong>{pendientes} por enviar · {rechazados.length} rechazados</strong>
            <button className="gamma-principal" disabled={ocupado || !online || !pendientes} onClick={ejecutar}>{ocupado ? 'Procesando...' : 'Actualizar y sincronizar'}</button></div>
            <p className="gamma-ayuda">{online ? 'Los registros se conservan en el dispositivo hasta confirmar su envío.' : 'Sin conexión. Los registros guardados se conservan hasta que puedas sincronizar.'}</p>
        </section>
        {rechazados.length > 0 && <section className="gamma-envios-rechazados"><h3>Requieren revisión</h3>{rechazados.map(tarjeta)}</section>}
        {porEnviar.length > 0 ? <section><h3>Guardados en este dispositivo</h3>{porEnviar.map(tarjeta)}</section> : <p>No hay registros pendientes de envío.</p>}
        {restantes.length > 0 && <details><summary>Otros envíos ({restantes.length})</summary>{restantes.map(tarjeta)}</details>}
    </section>;
}

function Actividad({ snapshot, operaciones }) {
    const nombreTarea=id=>(snapshot?.obras || []).flatMap(obraDisponible=>obraDisponible.tareas || []).find(tareaCatalogo=>Number(tareaCatalogo.id_detalle_presupuesto)===Number(id))?.descripcion;
    const claveHoja=(id,unidad,alternativa)=>id!=null?`hoja:${id}:${unidad ?? 'anterior'}`:alternativa;
    const registros = [
        ...operaciones.filter(operacionLocal=>operacionLocal.estado!=='sustituida').map(operacionLocal=>({clave:operacionLocal.tipo==='HOJA'?claveHoja(operacionLocal.datos.id_detalle_presupuesto,operacionLocal.datos.numero_unidad,operacionLocal.id_operacion_offline):operacionLocal.id_operacion_offline,fecha:operacionLocal.creado_en,
            texto:operacionLocal.tipo==='HOJA'
                ? `Hoja de servicio${nombreTarea(operacionLocal.datos.id_detalle_presupuesto)?`: ${nombreTarea(operacionLocal.datos.id_detalle_presupuesto)}`:''} · Unidad ${operacionLocal.datos.numero_unidad ?? 'sin indicar'} - ${operacionLocal.datos.estado || 'Borrador'} - ${operacionLocal.estado==='enviada'?'sincronizada':operacionLocal.estado}`
                : `${operacionLocal.tipo === 'CIERRE' ? 'Entrega del trabajo' : operacionLocal.tipo === 'PRESUPUESTO' ? 'Presupuesto' : 'Recepción'} - ${operacionLocal.estado}`})),
        ...(snapshot?.hojas || []).filter(hojaServicio=>!operaciones.some(operacionLocal=>operacionLocal.id_operacion_offline===hojaServicio.id_operacion_offline || (operacionLocal.tipo==='HOJA' && Number(operacionLocal.datos.id_detalle_presupuesto)===Number(hojaServicio.id_detalle_presupuesto) && Number(operacionLocal.datos.numero_unidad ?? 1)===Number(hojaServicio.numero_unidad))))
            .map(hojaServicio=>({clave:claveHoja(hojaServicio.id_detalle_presupuesto,hojaServicio.numero_unidad,`servidor:${hojaServicio.id_hoja_servicio}`),fecha:hojaServicio.fecha_servicio,
                texto:`Hoja de servicio${nombreTarea(hojaServicio.id_detalle_presupuesto)?`: ${nombreTarea(hojaServicio.id_detalle_presupuesto)}`:''} · Unidad ${hojaServicio.numero_unidad} - ${hojaServicio.estado || 'Borrador'} - sincronizada`}))
    ].sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha)));
    // Muestra la última versión por tarea, sin eliminar operaciones de la cola.
    const vistas=new Set();
    const recientes=registros.filter(registro=>{
        if(vistas.has(registro.clave))return false;
        vistas.add(registro.clave);
        return true;
    }).slice(0,5);
    return <section className="gamma-panel"><h2>Actividad reciente</h2>{recientes.length ? <ul>{recientes.map(registro=><li key={registro.clave}>{registro.texto}</li>)}</ul> : <p>Todavía no hay actividad descargada o local.</p>}</section>;
}

function MisMateriales({ snapshot, operaciones }) {
    const materiales = misMateriales(snapshot,operaciones);
    return <section><h2>Mis materiales</h2>
        <p className="gamma-ayuda">Materiales a tu cargo que aún no has utilizado. Las cantidades consideran los consumos guardados en este dispositivo.</p>
        <p className="gamma-ayuda">Última descarga: {snapshot.actualizado_en ? new Date(snapshot.actualizado_en).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : 'Sin fecha disponible'}</p>
        {!materiales.length && <div className="gamma-panel"><strong>Sin materiales pendientes de usar</strong><p className="gamma-ayuda">Si recibiste una nueva entrega, sincroniza para actualizar los datos.</p></div>}
        <div className="gamma-materiales-lista">{materiales.map(material => <article className="gamma-panel gamma-material-fila" key={material.id_articulo}>
            <div><h3>{material.nombre}</h3>{material.codigo_interno && <p className="gamma-ayuda">{material.codigo_interno}</p>}</div>
            {!!material.cantidad_pendiente && <details>
                <summary>{cantidadVisible(material.cantidad_pendiente)} pendientes de actualizar en el saldo</summary>
                <p className="gamma-ayuda">Saldo de la última descarga: {cantidadVisible(material.cantidad_confirmada)}. Disponible para registrar: {cantidadVisible(material.cantidad)}.</p>
                <ul>{material.consumos_pendientes.map((consumo, indice) => <li key={`${consumo.clave_hoja}:${consumo.id_asignacion}:${indice}`}>
                    {consumo.obra} · {consumo.tarea} · Unidad {consumo.numero_unidad}: {cantidadVisible(consumo.cantidad)} {material.unidad_medida}
                </li>)}</ul>
            </details>}
            <div className="gamma-material-cantidad"><span>Disponible</span><strong>{cantidadVisible(material.cantidad)}</strong>
                <span>{({UN: Number(material.cantidad) === 1 ? 'unidad' : 'unidades', M: Number(material.cantidad) === 1 ? 'metro' : 'metros', M2:'m²', M3:'m³', KG: Number(material.cantidad) === 1 ? 'kilogramo' : 'kilogramos', L: Number(material.cantidad) === 1 ? 'litro' : 'litros'})[material.unidad_medida] || material.unidad_medida}</span></div>
        </article>)}</div>
    </section>;
}

function Obras({ snapshot, operaciones }) {
    const obras = snapshot.obras.filter(obraDisponible => obraDisponible.estado !== 'Cancelada').sort((a,b)=>Number(b.nombre_servicio === 'Emergencia')-Number(a.nombre_servicio === 'Emergencia') || a.id_obra-b.id_obra);
    return <section><h2>Mis obras</h2>
        {!obras.length && <p>No hay obras asignadas en la descarga.</p>}
        <div className="gamma-obras">{obras.map(obra=>{
            const unidades = unidadesObra(obra);
            const completadas = unidades.filter(unidadContratada => hojaActual(snapshot, operaciones, unidadContratada.id_detalle_presupuesto, unidadContratada.numero_unidad)?.estado === 'Completada').length;
            return <Link className="gamma-tarjeta gamma-obra-tarjeta" key={obra.id_obra} to={`/terreno/obras/${obra.id_obra}`}>
                <div className="gamma-fila"><strong>{obraNombre(obra)}</strong><span className="gamma-etiqueta">{obra.estado}</span></div>
                <span>{obra.razon_social}</span>
                <span className={obra.nombre_servicio === 'Emergencia' ? 'gamma-emergencia' : 'gamma-ayuda'}>{obra.nombre_servicio === 'Emergencia' ? 'Prioridad: emergencia' : obra.nombre_servicio}</span>
                <div className="gamma-progreso"><span>{completadas} de {unidades.length} tareas completadas</span>
                    <progress value={completadas} max={unidades.length || 1} aria-label={`Avance de ${obraNombre(obra)}`} /></div>
            </Link>;
        })}</div>
        <Actividad snapshot={snapshot} operaciones={operaciones} />
    </section>;
}

function PresupuestoTerreno({ usuarioId, snapshot, obra, alGuardar, bloqueado }) {
    const {datos,cambiar,listo,iniciado,error,limpiar}=useBorrador(usuarioId,`PRESUPUESTO:${obra.id_obra}`,{id_obra:obra.id_obra,id_categoria_servicio:'',detalles:[]});
    const [fallo,setFallo]=useState('');
    const [mensaje,setMensaje]=useState('');
    const [ocupado,setOcupado]=useState(false);
    const detalles=datos.detalles || [];
    const tareas=(snapshot.tareas || []).filter(tareaCatalogo=>String(tareaCatalogo.id_categoria_servicio)===String(datos.id_categoria_servicio));
    const subtotal=detalles.reduce((numero,linea)=>numero+(/^\d+$/.test(String(linea.cantidad)) && /^\d+$/.test(String(linea.precio_neto_unitario)) ? BigInt(linea.cantidad)*BigInt(linea.precio_neto_unitario) : 0n),0n);
    const iva=(subtotal*19n+50n)/100n;
    function modificar(indice,campo,valor) {
        cambiar({...datos,detalles:detalles.map((linea,i)=>i===indice?{...linea,[campo]:valor}:linea)});
    }
    async function guardar(evento) {
        evento.preventDefault();
        setFallo('');
        setOcupado(true);
        try {
            if(!detalles.length) throw new Error('Agrega al menos una tarea.');
            if(detalles.some(linea=>!/^\d{1,3}$/.test(String(linea.cantidad)) || Number(linea.cantidad)<1 || Number(linea.cantidad)>100 || !/^\d{1,14}$/.test(String(linea.precio_neto_unitario)) || !linea.descripcion.trim())) throw new Error('Revisa cantidades entre 1 y 100, descripciones y precios.');
            if(subtotal+iva>999999999999n) throw new Error('El total supera el importe permitido.');
            await guardarOperacion(usuarioId,'PRESUPUESTO',{id_obra:obra.id_obra,id_categoria_servicio:Number(datos.id_categoria_servicio),detalles});
            await limpiar();
            await alGuardar();
            setMensaje('Presupuesto guardado. Envía desde Pendientes para su revisión en oficina.');
        } catch(errorOperacion) {
            setFallo(errorTexto(errorOperacion));
        } finally {
            setOcupado(false);
        }
    }
    return <form className="gamma-panel" onSubmit={guardar}><h2>Crear presupuesto</h2><p>Cliente: <strong>{obra.razon_social}</strong></p>
        {!snapshot.categorias && <p role="status">Vuelve al inicio y descarga los datos para disponer de las categorías y tareas.</p>}
        {error && <p role="alert">{error}</p>}{fallo && <p role="alert">{fallo}</p>}{mensaje && <p role="status">{mensaje}</p>}
        <fieldset disabled={!listo || ocupado || (bloqueado && !iniciado)}>
            <label>Categoría de servicio<select required value={datos.id_categoria_servicio} onChange={evento=>{
                if(!detalles.length || window.confirm('Cambiar categoría quitará las tareas seleccionadas.')) cambiar({...datos,id_categoria_servicio:evento.target.value,detalles:[]});
            }}><option value="">Selecciona una categoría</option>{(snapshot.categorias || []).map(categoria=><option key={categoria.id_categoria_servicio} value={categoria.id_categoria_servicio}>{categoria.nombre_servicio}</option>)}</select></label>
            {datos.id_categoria_servicio && <details className="gamma-presupuesto-catalogo"><summary>Agregar tareas del catálogo</summary>
                {!tareas.length && <p>No hay tareas de esta categoría en la descarga.</p>}
                <ul className="gamma-recepcion-materiales">{tareas.map(tareaCatalogo => {
                    const agregada = detalles.some(linea => linea.id_tarea === tareaCatalogo.id_tarea);
                    return <li key={tareaCatalogo.id_tarea}><div><strong>{tareaCatalogo.nombre_tarea}</strong><span className="gamma-ayuda">Precio neto sugerido: ${pesos(tareaCatalogo.precio_neto)}</span></div>
                        <button type="button" disabled={agregada} onClick={() => {
                            if (!agregada) cambiar({...datos,detalles:[...detalles,{id_tarea:tareaCatalogo.id_tarea,descripcion:tareaCatalogo.nombre_tarea,cantidad:'1',precio_neto_unitario:String(tareaCatalogo.precio_neto).split('.')[0]}]});
                        }}>{agregada ? 'Agregada' : '+ Agregar'}</button></li>;
                })}</ul>
            </details>}
            {datos.id_categoria_servicio && <div className="gamma-presupuesto-seleccion"><h3>Tareas del presupuesto <span className="gamma-etiqueta">{detalles.length}</span></h3>
                {!detalles.length && <p className="gamma-ayuda">Abre el catálogo y agrega las tareas que necesitas.</p>}
            </div>}
            {detalles.map((linea,itemChecklist)=><fieldset className="gamma-panel gamma-presupuesto-tarea" key={linea.id_tarea}><legend>Tarea {itemChecklist + 1}</legend>
                <p className="gamma-presupuesto-tarea-nombre"><strong>{linea.descripcion}</strong></p>
                <div className="gamma-campos"><label>Cantidad<input required type="number" min="1" max="100" step="1" inputMode="numeric" value={linea.cantidad} onChange={evento=>modificar(itemChecklist,'cantidad',evento.target.value)} /></label>
                <label>Precio neto unitario (CLP)<input required type="number" min="0" max="99999999999999" step="1" inputMode="numeric" onWheel={evitarCambioConRueda} value={linea.precio_neto_unitario} onChange={evento=>modificar(itemChecklist,'precio_neto_unitario',evento.target.value)} /></label></div>
                <button type="button" onClick={()=>cambiar({...datos,detalles:detalles.filter((_,j)=>j!==itemChecklist)})}>Quitar tarea</button>
            </fieldset>)}
            <dl className="gamma-presupuesto-totales" aria-label="Totales del presupuesto en pesos chilenos">
                <div><dt>Neto</dt><dd>${pesos(subtotal.toString())}</dd></div>
                <div><dt>IVA (19 %)</dt><dd>${pesos(iva.toString())}</dd></div>
                <div><dt>Total (CLP)</dt><dd>${pesos((subtotal+iva).toString())}</dd></div>
            </dl>
            <button className="gamma-principal" disabled={bloqueado || !detalles.length}>{ocupado?'Guardando...':'Guardar para sincronizar'}</button>
        </fieldset>
    </form>;
}

function HojaDeObra({usuarioId,snapshot,operaciones,obra,alGuardar,bloqueado}) {
    const {idDetalle,unidad}=useParams();
    const tarea=(obra.tareas || []).find(tareaCatalogo=>String(tareaCatalogo.id_detalle_presupuesto)===idDetalle);
    if(!tarea) return <p role="alert">La tarea no pertenece a esta obra o no esta descargada.</p>;
    const numeroUnidad=Number(unidad || 1);
    if(!Number.isInteger(numeroUnidad)||numeroUnidad<1||numeroUnidad>Number(tarea.cantidad))return <p role="alert">La unidad no pertenece a esta tarea contratada.</p>;
    return <HojaTarea key={`${idDetalle}:${numeroUnidad}`} usuarioId={usuarioId} snapshot={snapshot} operaciones={operaciones} obra={obra} tarea={tarea} numeroUnidad={numeroUnidad} alGuardar={alGuardar} bloqueado={bloqueado} />;
}

function ApartadoObra({ snapshot, usuarioId, operaciones, alGuardar, bloqueado }) {
    const {idObra}=useParams();
    const ubicacionObra = useLocation();
    const enDetalle = new RegExp(`^/terreno/obras/${idObra}/?$`).test(ubicacionObra.pathname);
    const obra=snapshot.obras.find(obraDisponible=>String(obraDisponible.id_obra)===idObra);
    if(!obra) return <section className="gamma-panel"><h2>Obra no disponible</h2><p>La obra no está en los datos descargados o ya finalizó.</p><Link className="gamma-volver" to="/terreno/obras">Volver a mis obras</Link></section>;
    const hojas=(snapshot.hojas || []).filter(hojaServicio=>String(hojaServicio.id_obra)===idObra);
    const locales=operaciones.filter(operacionLocal=>operacionLocal.tipo==='HOJA' && String(operacionLocal.datos.id_obra)===idObra && !['rechazada','sustituida'].includes(operacionLocal.estado));
    const cierre=operaciones.some(operacionLocal=>operacionLocal.tipo==='CIERRE' && String(operacionLocal.datos.id_obra)===idObra && !['rechazada', 'sustituida'].includes(operacionLocal.estado));
    const suspendida = obra.estado === 'Suspendida';
    const puedeTrabajar=obra.estado==='En proceso' && !cierre;
    const unidades=unidadesObra(obra);
    const puedeCerrar=puedeTrabajar && !!unidades.length && unidades.every(unidadContratada=>hojaActual(snapshot,operaciones,unidadContratada.id_detalle_presupuesto,unidadContratada.numero_unidad)?.estado==='Completada');
    const completadas = unidades.filter(unidadContratada => hojaActual(snapshot, operaciones, unidadContratada.id_detalle_presupuesto, unidadContratada.numero_unidad)?.estado === 'Completada').length;
    const cierrePendiente = operaciones.some(operacionLocal => operacionLocal.tipo === 'CIERRE' && String(operacionLocal.datos.id_obra) === idObra && operacionLocal.estado === 'pendiente');
    return <section>{enDetalle && <Link className="gamma-volver" to="/terreno/obras">Volver a mis obras</Link>}
        <div className="gamma-obra-cabecera"><div className="gamma-fila"><h2>{obraNombre(obra)}</h2><span className="gamma-etiqueta">{obra.estado}</span></div>
            <p>{obra.razon_social}</p><p className={obra.nombre_servicio === 'Emergencia' ? 'gamma-emergencia' : 'gamma-ayuda'}>{obra.nombre_servicio === 'Emergencia' ? 'Prioridad: emergencia' : obra.nombre_servicio}</p></div>
        <Routes>
            <Route path="tareas/:idDetalle/unidades/:unidad" element={obra.estado==='En proceso' ? <HojaDeObra usuarioId={usuarioId} snapshot={snapshot} operaciones={operaciones} obra={obra} alGuardar={alGuardar} bloqueado={bloqueado} /> : <p>La obra no admite nuevos registros.</p>} />
            <Route path="presupuesto" element={puedeTrabajar ? <PresupuestoTerreno key={idObra} usuarioId={usuarioId} snapshot={snapshot} obra={obra} alGuardar={alGuardar} bloqueado={bloqueado} /> : <p>La obra no admite nuevos registros.</p>} />
            <Route path="cierre" element={puedeCerrar ? <FormularioTerreno key={`CIERRE:${idObra}`} usuarioId={usuarioId} snapshot={snapshot} tipo="CIERRE" operaciones={operaciones} alGuardar={alGuardar} bloqueado={bloqueado} idObra={idObra} /> : cierre ? <p role="status">Trabajo guardado. Sincroniza para enviarlo a revisión.</p> : <p>Completa las hojas de todas las tareas antes de enviar el trabajo.</p>} />
            <Route path="*" element={<>
                {suspendida && <p role="status">Obra suspendida: se pueden enviar registros ya guardados, pero no iniciar ni continuar tareas.</p>}
                <section className="gamma-panel"><div className="gamma-fila"><h3>Tareas</h3><span>{completadas} de {unidades.length} completadas</span></div>
                    {!suspendida && unidades.length ? <div className="gamma-obras">{unidades.map(unidadContratada=>{
                        const hoja=hojaActual(snapshot,operaciones,unidadContratada.id_detalle_presupuesto,unidadContratada.numero_unidad);
                        return <Link className="gamma-tarjeta gamma-tarea-fila" key={`${unidadContratada.id_detalle_presupuesto}:${unidadContratada.numero_unidad}`} to={`tareas/${unidadContratada.id_detalle_presupuesto}/unidades/${unidadContratada.numero_unidad}`}>
                            <div><strong>{unidadContratada.descripcion}</strong><span className="gamma-ayuda">Unidad {unidadContratada.numero_unidad} de {Number(unidadContratada.cantidad)}</span></div>
                            <div><span className="gamma-etiqueta">{hoja?.estado === 'Borrador' ? 'En curso' : hoja?.estado || 'Sin iniciar'}</span><span className="gamma-tarea-accion">{!hoja?'Iniciar':hoja.estado==='Completada'?'Ver hoja':'Continuar'} <span aria-hidden="true">→</span></span></div></Link>;
                    })}</div> : suspendida ? <ul>{unidades.map(unidadContratada => <li key={`${unidadContratada.id_detalle_presupuesto}:${unidadContratada.numero_unidad}`}>{unidadContratada.descripcion} · Unidad {unidadContratada.numero_unidad} · {hojaActual(snapshot,operaciones,unidadContratada.id_detalle_presupuesto,unidadContratada.numero_unidad)?.estado || 'Sin iniciar'}</li>)}</ul> : <p>El presupuesto no contiene tareas detalladas. Revisa su definicion en el ERP.</p>}
                    <details><summary>Estado de los registros</summary><p>Hojas recibidas en oficina: {hojas.length}. Actualizaciones en este dispositivo sin confirmar: {locales.filter(obraDisponible=>obraDisponible.estado!=='enviada').length}.</p></details>
                </section>
                <section className="gamma-panel gamma-entrega"><h3>Entrega del trabajo</h3>
                    {suspendida ? <p>Obra suspendida. Puedes sincronizar los registros que ya guardaste.</p> : cierre ? <p role="status">{cierrePendiente ? 'Cierre y firma guardados en este dispositivo. Sincroniza para enviarlos a oficina.' : 'Cierre registrado. Consulta Pendientes para comprobar el resultado del envío.'}</p> : puedeCerrar ? <><p>Tareas completas. Falta la firma de conformidad del cliente.</p><Link className="gamma-tarjeta" to="cierre">Firmar conformidad y guardar cierre <span aria-hidden="true">→</span></Link></> : <p>Completa las {unidades.length - completadas} tareas restantes antes de firmar la conformidad.</p>}
                </section>
                {puedeTrabajar && <div className="gamma-presupuesto-acceso"><Link to="presupuesto"><i className="bi bi-file-earmark-plus" aria-hidden="true" /> Crear presupuesto</Link><span className="gamma-ayuda">Para un trabajo adicional de este cliente.</span></div>}
            </>} />
        </Routes>
    </section>;
}

export default function PortalGamma() {
    const { usuario, logout } = useAuth();
    const ubicacion = useLocation();
    const navigate = useNavigate();
    const inicio = ['/terreno','/terreno/'].includes(ubicacion.pathname);
    // Los formularios de presupuesto y tareas regresan a su obra, incluso al recargar.
    const obraFormulario = ubicacion.pathname.match(/^\/terreno\/obras\/(\d+)\/(?:presupuesto|tareas\/\d+(?:\/unidades\/\d+)?)\/?$/)?.[1];
    const usuarioId = usuario.id_usuario;
    const [ahora, setAhora] = useState(Date.now);
    const [snapshot, setSnapshot] = useState(null);
    const [operaciones, setOperaciones] = useState([]);
    const [cargando, setCargando] = useState(true);
    const [ocupado, setOcupado] = useState(false);
    const [error, setError] = useState('');
    const [mensaje, setMensaje] = useState('');
    const [online, setOnline] = useState(navigator.onLine);
    const [rutaMensaje, setRutaMensaje] = useState('');
    useEffect(() => {
        let activo = true;
        Promise.all([leerDescarga(usuarioId), listarOperaciones(usuarioId)]).then(([datos, cola]) => {
            if (activo) {
                setSnapshot(datos);
                setOperaciones(cola);
            }
        }).catch(errorOperacion => {
            if (activo) setError(errorTexto(errorOperacion));
        }).finally(() => {
            if (activo) setCargando(false);
        });
        const conectado = () => setOnline(navigator.onLine);
        window.addEventListener('online', conectado);
        window.addEventListener('offline', conectado);
        return () => {
            activo = false;
            window.removeEventListener('online', conectado);
            window.removeEventListener('offline', conectado);
        };
    }, [usuarioId]);
    useEffect(() => {
        let activo = true;
        const actualizar = () => {
            setAhora(Date.now());
            listarOperaciones(usuarioId).then(cola => {
                if (activo) setOperaciones(cola);
            }).catch(() => {});
        };
        const reloj = setInterval(actualizar, 60000);
        window.addEventListener('gamma-datos-locales', actualizar);
        window.addEventListener('focus', actualizar);
        return () => {
            activo = false;
            clearInterval(reloj);
            window.removeEventListener('gamma-datos-locales', actualizar);
            window.removeEventListener('focus', actualizar);
        };
    }, [usuarioId]);
    const actualizarCola = async () => setOperaciones(await listarOperaciones(usuarioId));
    async function corregirCierre(idObra) {
        if (ocupado) return;
        setOcupado(true);
        setError('');
        setMensaje('');
        setRutaMensaje(ubicacion.pathname);
        try {
            await corregirCierreRechazado(usuarioId, idObra);
            setSnapshot(await leerDescarga(usuarioId));
            await actualizarCola();
            navigate(`/terreno/obras/${idObra}/cierre`);
        } catch (errorOperacion) {
            setError(errorTexto(errorOperacion));
        } finally {
            setOcupado(false);
        }
    }
    async function ejecutar() {
        if (ocupado) return;
        setOcupado(true);
        setError('');
        setMensaje('');
        setRutaMensaje(ubicacion.pathname);
        try {
            if (!operaciones.some(obraDisponible => obraDisponible.estado === 'pendiente')) {
                setSnapshot(await descargarDatos(usuarioId));
                setMensaje('Datos descargados. Ya puedes preparar registros sin conexión.');
            } else {
                const resultado = await sincronizarPendientes(usuarioId);
                setSnapshot(await leerDescarga(usuarioId));
                if (resultado.errorDescarga) setError(resultado.errorDescarga);
                setMensaje(`Sincronización: ${resultado.enviadas} enviadas, ${resultado.rechazadas} rechazadas, ${resultado.pendientes} pendientes. Los cambios de las obras se consultaron antes del envío.`);
            }
        } catch (errorOperacion) {
            setError(errorTexto(errorOperacion));
        }
        finally {
            try {
            await actualizarCola();
        } catch (errorOperacion) {
            setError(errorTexto(errorOperacion));
        }
            setOcupado(false);
        }
    }
    // Agrupa solo la presentación; la sincronización conserva todas las versiones.
    const gruposEnvio=new Map();
    for(const item of [...operaciones].sort((a,b)=>String(b.creado_en).localeCompare(String(a.creado_en)))) {
        if(item.estado==='sustituida')continue;
        const clave=item.tipo==='HOJA' && item.datos.id_detalle_presupuesto!=null
            ? `hoja:${item.datos.id_detalle_presupuesto}:${item.datos.numero_unidad ?? 'anterior'}` : item.id_operacion_offline;
        if(!gruposEnvio.has(clave))gruposEnvio.set(clave,{...item,versiones:[]});
        gruposEnvio.get(clave).versiones.push(item);
    }
    const limite = estadoCola(operaciones, ahora);
    const envios=[...gruposEnvio.values()];
    const pendientes = envios.filter(item => item.versiones.some(versionEnvio=>versionEnvio.estado==='pendiente')).length;
    return <main className="gamma">
        <header><Link to="/terreno" aria-label="Ir al inicio de terreno"><img className="gamma-logo" src={logo} alt="Frio y Agroindustria" /></Link><div><h1>Portal de terreno</h1><p>{usuario.nombres} {usuario.apellidos} · {online ? 'Con conexión' : 'Sin conexión'}</p></div><button onClick={() => logout()}>Cerrar sesión</button></header>
        {!inicio && <Link className="gamma-volver" to={obraFormulario ? `/terreno/obras/${obraFormulario}` : '/terreno'}>{obraFormulario ? 'Volver a la obra' : 'Volver al inicio'}</Link>}
        {error && <p role="alert">{error}</p>}{mensaje && rutaMensaje === ubicacion.pathname && <p role="status">{mensaje}</p>}
        {!cargando && <ContinuidadGamma limite={limite} />}
        {cargando ? <p role="status">Cargando datos del dispositivo...</p> : <Routes>
            <Route index element={<>
                <InstalarGamma />
                <section className="gamma-panel" aria-label="Datos del dispositivo">
                    <div className="gamma-fila"><h2>Datos del dispositivo</h2><span className="gamma-etiqueta">{online ? 'Con conexión' : 'Sin conexión'}</span></div>
                    <p><strong>{pendientes ? `${pendientes} registros pendientes de envío` : 'Sin registros pendientes de envío'}</strong></p>
                    <p className="gamma-ayuda">Última descarga: {snapshot?.actualizado_en ? new Date(snapshot.actualizado_en).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : 'Sin datos descargados'}</p>
                    <button className="gamma-principal" disabled={ocupado || !online} onClick={ejecutar}>{ocupado ? 'Procesando...' : pendientes ? 'Actualizar y sincronizar' : 'Descargar datos'}</button>
                </section>
                <nav className="gamma-menu" aria-label="Portal de terreno"><NavLink to="/terreno/obras">Mis obras</NavLink><NavLink to="/terreno/materiales">Mis materiales</NavLink><NavLink to="/terreno/recepciones">Recepciones</NavLink><NavLink to="/terreno/pendientes">Pendientes ({pendientes})</NavLink></nav>
                <Actividad snapshot={snapshot} operaciones={operaciones} />
            </>} />
            <Route path="pendientes" element={<Pendientes envios={envios} snapshot={snapshot} pendientes={pendientes} ocupado={ocupado} online={online} ejecutar={ejecutar} corregirCierre={corregirCierre} />} />
            <Route path="obras" element={snapshot ? <Obras snapshot={snapshot} operaciones={operaciones} /> : <p>Descarga los datos desde el inicio antes de trabajar sin conexión.</p>} />
            <Route path="obras/:idObra/*" element={snapshot ? <ApartadoObra snapshot={snapshot} usuarioId={usuarioId} operaciones={operaciones} alGuardar={actualizarCola} bloqueado={limite.bloqueado} /> : <p>Descarga los datos desde el inicio.</p>} />
            <Route path="materiales" element={snapshot ? <MisMateriales snapshot={snapshot} operaciones={operaciones} /> : <p>Descarga los datos desde el inicio para consultar tus materiales.</p>} />
            <Route path="recepciones" element={snapshot ? <FormularioTerreno key="FIRMA_RECEPCION" usuarioId={usuarioId} snapshot={snapshot} tipo="FIRMA_RECEPCION" operaciones={operaciones} alGuardar={actualizarCola} bloqueado={limite.bloqueado} /> : <p>Descarga los datos desde el inicio.</p>} />
            <Route path="*" element={<p>Selecciona una opción desde el <Link to="/terreno">inicio de terreno</Link>.</p>} />
        </Routes>}
        {!cargando && (inicio || ubicacion.pathname === '/terreno/pendientes') && <AlmacenamientoGamma hayPendientes={limite.pendientes > 0} />}
    </main>;
}
