/*
 * Almacenamiento y sincronización del trabajo de terreno mediante IndexedDB.
 * Gestiona descargas, borradores y operaciones pendientes; conserva los rechazos para corregirlos y limpia datos según la confirmación del servidor.
 */

import { api } from '../api/cliente';
import { identidadToken } from './sesion';
import { errorAlmacenamiento } from './almacenamientoGamma';
import { estadoCola } from './continuidadGamma';

let apertura;
let sincronizacion;
function base() {
    if (!apertura) apertura = new Promise((resolve, reject) => {
        const solicitud = indexedDB.open('sigef-gamma', 1);
        solicitud.onupgradeneeded = () => solicitud.result.createObjectStore('registros', { keyPath: 'clave' });
        solicitud.onsuccess = () => resolve(solicitud.result);
        solicitud.onerror = () => { apertura = null; reject(solicitud.error); };
        solicitud.onblocked = () => { apertura = null; reject(new Error('Cierra las otras pestañas de terreno para actualizar el almacenamiento.')); };
    });
    return apertura;
}

async function consultar(modo, operacion) {
    try {
        const db = await base();
        return await new Promise((resolve, reject) => {
            const transaccion = db.transaction('registros', modo);
            const solicitud = operacion(transaccion.objectStore('registros'));
            let errorSolicitud;
            solicitud.onerror = () => { errorSolicitud = solicitud.error; };
            transaccion.oncomplete = () => resolve(solicitud.result);
            transaccion.onerror = () => reject(errorSolicitud || transaccion.error);
            transaccion.onabort = () => reject(errorSolicitud || transaccion.error || new Error('No se pudo guardar en este dispositivo.'));
        });
    } catch (error) {
        throw errorAlmacenamiento(error);
    }
}
function prefijo(usuarioId) {
    if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0) throw new Error('Usuario inválido.');
    return `usuario:${usuarioId}:`;
}
function comprobarSesion(usuarioId) {
    const identidad = identidadToken(localStorage.getItem('gamma-token'));
    if (!identidad || identidad.id_usuario !== usuarioId) throw new Error('Vuelve a iniciar sesión con el mismo técnico para sincronizar sus registros.');
}
const leer = clave => consultar('readonly', almacen => almacen.get(clave));
const escribir = registro => consultar('readwrite', almacen => almacen.put(registro));

// La lectura del limite y el alta comparten transaccion: dos pestañas no pueden superar 100.
async function guardarConLimite(usuarioId, registro, conservarExistente = false) {
    try {
        const db = await base();
        await new Promise((resolve, reject) => {
            const tx = db.transaction('registros', 'readwrite');
            const almacen = tx.objectStore('registros');
            const inicio = prefijo(usuarioId);
            let fallo;
            const comprobarAlta = () => {
                const solicitud = almacen.getAll(IDBKeyRange.bound(inicio, `${inicio}\uffff`));
                solicitud.onsuccess = () => {
                    if (estadoCola(solicitud.result).bloqueado) {
                        fallo = new Error('Sincroniza los registros pendientes antes de crear nuevos. Puedes conservar los borradores ya iniciados.');
                        tx.abort();
                        return;
                    }
                    almacen.put(registro);
                };
            };
            if (conservarExistente) {
                // Editar un borrador existente no exige releer toda la cola en cada pulsacion.
                const anterior = almacen.get(registro.clave);
                anterior.onsuccess = () => anterior.result ? almacen.put(registro) : comprobarAlta();
            } else comprobarAlta();
            tx.oncomplete = resolve;
            tx.onerror = () => reject(fallo || tx.error);
            tx.onabort = () => reject(fallo || tx.error);
        });
        if (!conservarExistente) window.dispatchEvent(new Event('gamma-datos-locales'));
    } catch (error) { throw errorAlmacenamiento(error); }
}

export async function leerDescarga(usuarioId) {
    return (await leer(`${prefijo(usuarioId)}descarga`))?.datos || null;
}
export async function descargarDatos(usuarioId) {
    comprobarSesion(usuarioId);
    const datos = await api('/api/gamma/descarga', { sesion: 'gamma' });
    comprobarSesion(usuarioId);
    await escribir({ clave: `${prefijo(usuarioId)}descarga`, datos });
    return datos;
}
export async function guardarOperacion(usuarioId, tipo, datos) {
    const id = crypto.randomUUID();
    const operacion = { clave: `${prefijo(usuarioId)}operacion:${id}`, id_operacion_offline: id, tipo,
        datos: structuredClone(datos), estado: 'pendiente', creado_en: new Date().toISOString() };
    await guardarConLimite(usuarioId, operacion);
    return operacion;
}
export async function listarOperaciones(usuarioId) {
    const inicio = `${prefijo(usuarioId)}operacion:`;
    const registros = await consultar('readonly', almacen => almacen.getAll(IDBKeyRange.bound(inicio, `${inicio}\uffff`)));
    return registros.sort((a, b) => a.creado_en.localeCompare(b.creado_en));
}

// Un rechazo confirmado se corrige con otra operación; nunca se modifica su UUID.
export async function corregirHojaRechazada(usuarioId, idDetalle, numeroUnidad=1) {
    const ejecutar=async()=>{
        const descarga=await descargarDatos(usuarioId);
        const versiones=(await listarOperaciones(usuarioId)).filter(o=>o.tipo==='HOJA' && Number(o.datos.id_detalle_presupuesto)===Number(idDetalle) && Number(o.datos.numero_unidad ?? 1)===Number(numeroUnidad) && o.estado!=='sustituida');
        if(versiones.some(o=>o.estado==='pendiente')) throw new Error('Sincroniza los envíos de esta hoja antes de corregirla.');
        const rechazada=[...versiones].reverse().find(o=>o.estado==='rechazada');
        if(!rechazada) throw new Error('Esta hoja no tiene un envío rechazado para corregir.');
        const servidor=(descarga.hojas || []).find(h=>Number(h.id_detalle_presupuesto)===Number(idDetalle) && Number(h.numero_unidad ?? 1)===Number(numeroUnidad));
        if(servidor?.estado==='Completada') throw new Error('La hoja ya está completada en el servidor y no puede editarse.');
        const obra=(descarga.obras || []).find(o=>Number(o.id_obra)===Number(rechazada.datos.id_obra));
        if(!obra || obra.estado!=='En proceso') throw new Error('La obra ya no admite cambios.');
        const tarea=(obra.tareas || []).find(t=>Number(t.id_detalle_presupuesto)===Number(idDetalle));
        if(rechazada.datos.numero_unidad==null && Number(tarea?.cantidad)!==1) throw new Error('El registro anterior agrupaba varias unidades. Conserva sus datos y distribuye el trabajo por unidad; no se asignará automáticamente a una sola.');
        const datos={...rechazada.datos,numero_unidad:Number(numeroUnidad),estado:'Borrador',operacion_base:servidor?.id_operacion_offline || null};
        const db=await base();
        await new Promise((resolve,reject)=>{
            const tx=db.transaction('registros','readwrite');
            const almacen=tx.objectStore('registros');
            for(const op of versiones.filter(o=>o.estado==='rechazada')) almacen.put({...op,estado:'sustituida'});
            almacen.put({clave:`${prefijo(usuarioId)}borrador:HOJA:${datos.id_obra}:${idDetalle}${Number(tarea.cantidad)===1?'':`:${numeroUnidad}`}`,datos});
            tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
        });
        return datos;
    };
    if(sincronizacion) throw new Error('Espera a que termine la sincronización.');
    return navigator.locks ? navigator.locks.request('sigef-gamma-sincronizacion',ejecutar) : ejecutar();
}

// Recupera un cierre rechazado como borrador; el nuevo envío recibirá otro UUID.
export async function corregirCierreRechazado(usuarioId, idObra) {
    const ejecutar = async () => {
        const descarga = await descargarDatos(usuarioId);
        const obra = (descarga.obras || []).find(item => Number(item.id_obra) === Number(idObra));
        if (!obra || obra.estado !== 'En proceso' || obra.firma_conformidad) {
            throw new Error('La obra ya no admite corregir su cierre. Revisa su estado en oficina.');
        }
        const db = await base();
        await new Promise((resolve, reject) => {
            const tx = db.transaction('registros', 'readwrite');
            const almacen = tx.objectStore('registros');
            const inicio = prefijo(usuarioId);
            let fallo;
            const solicitud = almacen.getAll(IDBKeyRange.bound(inicio, `${inicio}\uffff`));
            solicitud.onsuccess = () => {
                const cierres = solicitud.result.filter(item => item.tipo === 'CIERRE' && Number(item.datos?.id_obra) === Number(idObra));
                const rechazados = cierres.filter(item => item.estado === 'rechazada').sort((a, b) => a.creado_en.localeCompare(b.creado_en));
                if (!rechazados.length || cierres.some(item => ['pendiente', 'enviada'].includes(item.estado))) {
                    fallo = new Error('El cierre cambió. Actualiza Pendientes antes de corregirlo.');
                    tx.abort();
                    return;
                }
                const clave = `${inicio}borrador:CIERRE:${idObra}`;
                // Un borrador que el técnico ya editó tiene prioridad sobre el envío rechazado.
                if (!solicitud.result.some(item => item.clave === clave)) {
                    const datos = rechazados.at(-1).datos;
                    almacen.put({ clave, datos: { ...datos,
                        respuestas: Object.fromEntries((datos.respuestas || []).map(item => [item.id_item, item.valor_respuesta])),
                        materiales: Object.fromEntries((datos.materiales || []).map(item => [item.id_movimiento_asignacion, item.cantidad])),
                        firma_conformidad: datos.firma_conformidad || datos.firma_cliente_base64 || '',
                    } });
                }
                for (const anterior of rechazados) almacen.put({ ...anterior, estado: 'sustituida' });
            };
            tx.oncomplete = resolve;
            tx.onerror = () => reject(fallo || tx.error);
            tx.onabort = () => reject(fallo || tx.error);
        });
        window.dispatchEvent(new Event('gamma-datos-locales'));
    };
    if (sincronizacion) throw new Error('Espera a que termine la sincronización.');
    return navigator.locks ? navigator.locks.request('sigef-gamma-sincronizacion', ejecutar) : ejecutar();
}

// Retira la copia y la firma tras confirmar el servidor la entrega del trabajo.
async function retirarObraLocal(usuarioId, idObra) {
    const db = await base();
    const inicio = prefijo(usuarioId);
    await new Promise((resolve, reject) => {
        const tx = db.transaction('registros', 'readwrite');
        const almacen = tx.objectStore('registros');
        const cursor = almacen.openCursor(IDBKeyRange.bound(inicio, `${inicio}\uffff`));
        cursor.onsuccess = () => {
            const fila = cursor.result;
            if (!fila) return;
            const registro = fila.value;
            if (registro.clave === `${inicio}descarga`) {
                const datos = { ...registro.datos };
                for (const campo of ['obras', 'hojas', 'presupuestos']) datos[campo] = (datos[campo] || []).filter(x => Number(x.id_obra) !== Number(idObra));
                fila.update({ ...registro, datos });
            } else if (Number(registro.datos?.id_obra) === Number(idObra) &&
                (registro.clave.includes(':borrador:') || ['enviada','sustituida'].includes(registro.estado))) fila.delete();
            fila.continue();
        };
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
    });
}

// La misma operación conserva su UUID incluso si se corta la respuesta del servidor.
async function enviarPendientes(usuarioId, descarga) {
    comprobarSesion(usuarioId);
    let enviadas = 0;
    let rechazadas = 0;
    for (const operacion of (await listarOperaciones(usuarioId)).sort((a,b) => Number(a.tipo === 'CIERRE') - Number(b.tipo === 'CIERRE'))) {
        if (operacion.estado !== 'pendiente') continue;
        comprobarSesion(usuarioId);
        try {
            const { id_operacion_offline, tipo, datos } = operacion;
            const obraActual = (descarga.obras || []).find(o => Number(o.id_obra) === Number(datos.id_obra));
            if (tipo !== 'PRESUPUESTO' && datos.id_obra && obraActual?.estado === 'Cancelada') {
                // Se conserva la operación local, pero no se envía trabajo a una obra cancelada.
                await escribir({ ...operacion, estado: 'rechazada', error: 'La obra fue cancelada. Este registro se conserva en el dispositivo y no se envió.' });
                rechazadas++;
                continue;
            }
            if (tipo === 'CIERRE' && (await listarOperaciones(usuarioId)).some(x => x.tipo !== 'PRESUPUESTO' && x.id_operacion_offline !== id_operacion_offline && Number(x.datos?.id_obra) === Number(datos.id_obra) && !['enviada','sustituida'].includes(x.estado))) {
                await escribir({ ...operacion, error: 'Resuelve los registros pendientes o rechazados de esta obra antes de finalizar.' });
                continue;
            }
            const respuesta = await api('/api/gamma/sincronizar', { method: 'POST', sesion: 'gamma', body: { id_operacion_offline, tipo, datos } });
            await escribir({ ...operacion, estado: 'enviada', respuesta, error: null });
            if (tipo === 'CIERRE' && (respuesta.revision_pendiente === true || respuesta.estado === 'Finalizada') && Number(respuesta.id_obra) === Number(datos.id_obra)) await retirarObraLocal(usuarioId, datos.id_obra);
            enviadas++;
        } catch (error) {
            if (!error.status || error.status === 401 || error.status >= 500) {
                await escribir({ ...operacion, error: error.message });
                break;
            }
            await escribir({ ...operacion, estado: 'rechazada', error: error.message, errores: error.errores });
            rechazadas++;
        }
    }
    const pendientes = (await listarOperaciones(usuarioId)).filter(item => item.estado === 'pendiente').length;
    return { enviadas, rechazadas, pendientes };
}
export async function sincronizarPendientes(usuarioId) {
    if (sincronizacion) throw new Error('Ya hay una sincronización en curso en esta pestaña.');
    const ejecutar = async () => {
        // Si no se pueden consultar los cambios, no se inicia el envío de avances.
        const descarga = await descargarDatos(usuarioId);
        const resultado = await enviarPendientes(usuarioId, descarga);
        try { await descargarDatos(usuarioId); }
        catch { return { ...resultado, errorDescarga: 'Los envíos fueron procesados, pero no se pudo actualizar la descarga. Vuelve a descargar los datos.' }; }
        return resultado;
    };
    sincronizacion = navigator.locks
        ? navigator.locks.request('sigef-gamma-sincronizacion', ejecutar)
        : ejecutar();
    try { return await sincronizacion; }
    finally { sincronizacion = null; }
}
export async function guardarBorrador(usuarioId, clave, datos) {
    await guardarConLimite(usuarioId, { clave: `${prefijo(usuarioId)}borrador:${clave}`, datos: structuredClone(datos) }, true);
}
export async function leerBorrador(usuarioId, clave) {
    return (await leer(`${prefijo(usuarioId)}borrador:${clave}`))?.datos || null;
}
export async function borrarBorrador(usuarioId, clave) {
    await consultar('readwrite', almacen => almacen.delete(`${prefijo(usuarioId)}borrador:${clave}`));
}
