// Descarga y sincronización del trabajo registrado en terreno.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const { validar: validarPresupuesto } = require('../presupuestos/service');
const { comprobarCierre } = require('../obras/service');
const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const { idPositivo } = require('../../utils/catalogos');
const { uuidValido, fechaValida } = require('../../utils/validaciones');
const { escalar, decimal } = require('../../utils/decimales');
const { registrarAuditoria } = require('../auditoria/service');
const { analizar, restante, calcular } = require('../movimientos/service');
const { createHash } = require('node:crypto');
const { validarFirma: firma } = require('../../utils/firmas');

function invalido(mensaje = 'Hay datos inválidos en la operación') {
    throw new ErrorHttp(400, mensaje);
}
function objeto(valor) {
    return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}
// Rechaza estructuras y campos ajenos al formato de la operación recibida.
function campos(datos, permitidos) {
    if (!objeto(datos) || Object.keys(datos).some(clave => !permitidos.includes(clave))) invalido();
}
// Valida la precisión de cantidades y horas y devuelve su representación decimal exacta.
function numero(valor, enteros, decimales, positivo = false) {
    if (!['string', 'number'].includes(typeof valor) || !new RegExp(`^\\d{1,${enteros}}(?:\\.\\d{1,${decimales}})?$`).test(String(valor))) invalido();
    const valorEscalado = escalar(valor, decimales);
    if (positivo && valorEscalado === 0n) invalido('La cantidad debe ser mayor que cero');
    return decimal(valorEscalado, decimales);
}
// Normaliza cada tipo de operación y mantiene compatibilidad con envíos antiguos pendientes.
function validar(operacion) {
    campos(operacion, ['id_operacion_offline', 'tipo', 'datos']);
    if (!uuidValido(operacion.id_operacion_offline) || !['HOJA', 'CIERRE', 'FIRMA_RECEPCION', 'PRESUPUESTO'].includes(operacion.tipo)) invalido();
    const datosOperacion = operacion.datos;
    let datos;
    if (operacion.tipo === 'HOJA' && objeto(datosOperacion) && Object.hasOwn(datosOperacion, 'id_detalle_presupuesto')) {
        campos(datosOperacion, ['id_obra', 'id_detalle_presupuesto', 'numero_unidad', 'operacion_base', 'estado', 'fecha_servicio', 'horas_trabajadas', 'respuestas', 'materiales']);
        if (Object.hasOwn(datosOperacion, 'numero_unidad') && (!Number.isInteger(Number(datosOperacion.numero_unidad)) || Number(datosOperacion.numero_unidad) < 1 || Number(datosOperacion.numero_unidad) > 100)) invalido('Indica una unidad entre 1 y 100');
        if (!['Borrador', 'Completada'].includes(datosOperacion.estado) || !fechaValida(datosOperacion.fecha_servicio) || datosOperacion.fecha_servicio.startsWith('0000')) invalido();
        if (datosOperacion.operacion_base != null && !uuidValido(datosOperacion.operacion_base)) invalido();
        if (!Array.isArray(datosOperacion.respuestas) || datosOperacion.respuestas.length > 200 || !Array.isArray(datosOperacion.materiales) || datosOperacion.materiales.length > 100) invalido();
        datos = {
            id_obra: idPositivo(datosOperacion.id_obra),
            id_detalle_presupuesto: idPositivo(datosOperacion.id_detalle_presupuesto),
            operacion_base: datosOperacion.operacion_base?.toLowerCase() || null,
            ...(Object.hasOwn(datosOperacion, 'numero_unidad') ? {numero_unidad: idPositivo(datosOperacion.numero_unidad)}: {}),
            estado: datosOperacion.estado,
            fecha_servicio: datosOperacion.fecha_servicio,
            horas_trabajadas: numero(datosOperacion.horas_trabajadas, 3, 2),
            respuestas: datosOperacion.respuestas.map(respuesta => {
                campos(respuesta, ['id_item', 'pregunta', 'estado', 'observacion']);
                if (typeof respuesta.pregunta !== 'string' || !respuesta.pregunta.trim() || respuesta.pregunta.length > 255 || !['Pendiente', 'Completado', 'No aplica'].includes(respuesta.estado)) invalido('Revisa las comprobaciones de la hoja');
                const observacion = respuesta.observacion ?? '';
                if (typeof observacion !== 'string' || observacion.length > 255 || (respuesta.estado === 'No aplica' && !observacion.trim())) invalido('Indica el motivo de las comprobaciones que no aplican');
                return {
                    id_item: respuesta.id_item == null ? null: idPositivo(respuesta.id_item),
                    pregunta: respuesta.pregunta.trim(),
                    estado: respuesta.estado,
                    observacion: observacion.trim()
                };
            }),
            materiales: datosOperacion.materiales.map(material => {
                campos(material, ['id_movimiento_asignacion', 'cantidad']);
                return {id_movimiento_asignacion: idPositivo(material.id_movimiento_asignacion), cantidad: numero(material.cantidad, 9, 3, true)};
            })
        };
        const ids = datos.respuestas.filter(respuesta => respuesta.id_item != null).map(respuesta => respuesta.id_item);
        if (datos.estado === 'Completada' && escalar(datos.horas_trabajadas, 2) === 0n) invalido('Indica horas trabajadas mayores que cero antes de completar la hoja');
        if (new Set(ids).size !== ids.length || new Set(datos.respuestas.map(respuesta => respuesta.pregunta)).size !== datos.respuestas.length || new Set(datos.materiales.map(material => material.id_movimiento_asignacion)).size !== datos.materiales.length) invalido('No repitas comprobaciones ni asignaciones');
        if (datos.estado === 'Completada' && datos.respuestas.some(registro => registro.estado === 'Pendiente')) invalido('Resuelve todas las comprobaciones antes de completar la hoja');
    } else if (operacion.tipo === 'CIERRE' && objeto(datosOperacion) && Object.hasOwn(datosOperacion, 'firma_conformidad')) {
        campos(datosOperacion, ['id_obra', 'firma_conformidad']);
        datos = {id_obra: idPositivo(datosOperacion.id_obra), firma_conformidad: firma(datosOperacion.firma_conformidad)};
    } else if (operacion.tipo === 'HOJA' || operacion.tipo === 'CIERRE') {
        // Conserva la normalización de operaciones antiguas para reconocer sus UUID.
        campos(datosOperacion, ['id_obra', 'fecha_servicio', 'horas_trabajadas', 'firma_cliente_base64', 'respuestas', 'materiales']);
        if (!fechaValida(datosOperacion.fecha_servicio) || datosOperacion.fecha_servicio.startsWith('0000')) invalido('Selecciona una fecha válida');
        if (!Array.isArray(datosOperacion.respuestas) || datosOperacion.respuestas.length > 200 || !Array.isArray(datosOperacion.materiales) || datosOperacion.materiales.length > 100) invalido();
        datos = {
            id_obra: idPositivo(datosOperacion.id_obra),
            fecha_servicio: datosOperacion.fecha_servicio,
            horas_trabajadas: numero(datosOperacion.horas_trabajadas, 3, 2),
            firma_cliente_base64: firma(datosOperacion.firma_cliente_base64, operacion.tipo !== 'CIERRE'),
            respuestas: datosOperacion.respuestas.map(respuesta => {
                campos(respuesta, ['id_item', 'valor_respuesta']);
                if (typeof respuesta.valor_respuesta !== 'string' || respuesta.valor_respuesta.length > 255) invalido();
                return {id_item: idPositivo(respuesta.id_item), valor_respuesta: respuesta.valor_respuesta};
            }),
            materiales: datosOperacion.materiales.map(material => {
                campos(material, ['id_movimiento_asignacion', 'cantidad']);
                return {id_movimiento_asignacion: idPositivo(material.id_movimiento_asignacion), cantidad: numero(material.cantidad, 9, 3, true)};
            })
        };
        if (new Set(datos.respuestas.map(respuesta => respuesta.id_item)).size !== datos.respuestas.length || new Set(datos.materiales.map(material => material.id_movimiento_asignacion)).size !== datos.materiales.length) invalido('No repitas preguntas ni asignaciones en una hoja');
        if (operacion.tipo === 'HOJA' && datosOperacion.firma_cliente_base64) invalido('La firma del cliente corresponde al cierre de la obra');
    } else if (operacion.tipo === 'PRESUPUESTO') {
        campos(datosOperacion, ['id_obra', 'monto_total', 'id_categoria_servicio', 'detalles']);
        if (datosOperacion.detalles === undefined && datosOperacion.id_categoria_servicio === undefined
            && !/^\d{1,12}(\.0{1,2})?$/.test(String(datosOperacion.monto_total))) invalido('Ingresa un monto no negativo, en pesos enteros');
        datos = datosOperacion.detalles !== undefined || datosOperacion.id_categoria_servicio !== undefined
            ? {id_obra: idPositivo(datosOperacion.id_obra), ...validarPresupuesto({...datosOperacion, id_cliente: 1})}
            : {id_obra: idPositivo(datosOperacion.id_obra), monto_total: numero(datosOperacion.monto_total, 12, 2)};
        delete datos.id_cliente;
    } else {
        campos(datosOperacion, ['id_recepcion', 'firma']);
        datos = {id_recepcion: idPositivo(datosOperacion.id_recepcion), firma: firma(datosOperacion.firma)};
    }
    const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' }).format(new Date());
    if (datos.fecha_servicio && datos.fecha_servicio > hoy) invalido('La fecha del servicio no puede ser posterior a hoy');
    return {id_operacion_offline: operacion.id_operacion_offline.toLowerCase(), tipo: operacion.tipo, datos};
}
// Ordena claves sin cambiar el orden de las líneas; la huella permite comparar sin auditar firmas.
function canonical(valor) {
    if (Array.isArray(valor)) return valor.map(canonical);
    if (objeto(valor)) return Object.fromEntries(Object.keys(valor).sort().map(clave => [clave, canonical(valor[clave])]));
    return valor;
}
// Bloquea la obra y comprueba que el técnico pueda registrar el tipo de operación solicitado.
async function obraPropia(client, id, usuario, tipo = 'CIERRE') {
    const obra = (await client.query(`SELECT o.*, p.id_cliente FROM obra o JOIN presupuesto p USING(id_presupuesto)
        WHERE o.id_obra=$1 AND o.id_tecnico=$2 FOR UPDATE OF o`, [id, usuario])).rows[0];
    if (!obra) throw new ErrorHttp(403, 'La obra no está asignada a tu usuario');
    // Las propuestas no dependen del estado de ejecución; las hojas pendientes admiten suspensión.
    if (tipo !== 'PRESUPUESTO' && !(obra.estado === 'En proceso' || (tipo === 'HOJA' && obra.estado === 'Suspendida'))) throw new ErrorHttp(409, 'La obra debe estar En proceso para registrar esta operación');
    if (tipo !== 'PRESUPUESTO' && obra.firma_conformidad) throw new ErrorHttp(409, 'El trabajo ya fue enviado para revisión y finalización en el ERP');
    return obra;
}
// Comprueba versión y unidad contratada; guarda checklist y solo el incremento de consumo confirmado.
async function guardarHoja(client, entrada, usuario, uuid) {
    const obra = await obraPropia(client, entrada.id_obra, usuario, 'HOJA');
    let datosOperacion = entrada;
    const detalles = (await client.query(entrada.id_detalle_presupuesto
        ? 'SELECT * FROM detalle_presupuesto WHERE id_detalle_presupuesto=$1 FOR SHARE'
        : 'SELECT * FROM detalle_presupuesto WHERE id_presupuesto=$1 ORDER BY id_detalle_presupuesto FOR SHARE',
        [entrada.id_detalle_presupuesto || obra.id_presupuesto])).rows;
    if (detalles.length !== 1) throw new ErrorHttp(409, 'Selecciona la tarea contratada para guardar su hoja');
    const detalle = detalles[0];
    if (detalle.id_presupuesto !== obra.id_presupuesto) throw new ErrorHttp(403, 'La tarea no pertenece al presupuesto de esta obra');
    if (entrada.numero_unidad == null && Number(detalle.cantidad) !== 1) throw new ErrorHttp(409, 'Este registro antiguo no identifica una unidad. Revisa y distribuye el trabajo por unidades desde Gamma');
    const numeroUnidad = entrada.numero_unidad ?? 1;
    if (numeroUnidad > Number(detalle.cantidad)) invalido('La unidad supera la cantidad contratada');
    const anterior = (await client.query('SELECT * FROM hoja_de_servicio WHERE id_detalle_presupuesto=$1 AND numero_unidad=$2 FOR UPDATE', [detalle.id_detalle_presupuesto, numeroUnidad])).rows[0];
    const items = (await client.query('SELECT id_item,pregunta FROM item_checklist WHERE id_tarea=$1 ORDER BY id_item FOR SHARE', [detalle.id_tarea])).rows;
    // Una operacion antigua solo se asocia automaticamente si la obra tiene una tarea.
    if (!entrada.id_detalle_presupuesto) {
        datosOperacion = {
            ...entrada,
            id_detalle_presupuesto: detalle.id_detalle_presupuesto,
            operacion_base: null,
            estado: 'Completada',
            respuestas: entrada.respuestas.map(respuesta => {
                const item = items.find(itemCatalogo => itemCatalogo.id_item === respuesta.id_item);
                if (!item) invalido('Descarga los datos y revisa el checklist de esta tarea');
                return {
                    id_item: respuesta.id_item,
                    pregunta: item.pregunta,
                    estado: respuesta.valor_respuesta.trim() ? 'Completado': 'Pendiente',
                    observacion: respuesta.valor_respuesta
                };
            })
        };
    }
    if (anterior && (anterior.estado === 'Completada' || anterior.id_usuario !== usuario || anterior.id_operacion_offline !== datosOperacion.operacion_base)) throw new ErrorHttp(409, 'La hoja fue completada o modificada. Descarga los datos antes de continuar');
    if (!anterior && datosOperacion.operacion_base) throw new ErrorHttp(409, 'Falta sincronizar la version anterior de esta hoja');
    // Una descarga antigua puede conservar preguntas eliminadas. Se archivan sin vínculo al catálogo.
    // Consultar también otras tareas evita aceptar un identificador ajeno como si estuviera eliminado.
    const fueraDelCatalogo = datosOperacion.respuestas.filter(respuesta => respuesta.id_item != null
        && !items.some(item => item.id_item === respuesta.id_item)).map(respuesta => respuesta.id_item);
    if (fueraDelCatalogo.length) {
        const existentes = (await client.query('SELECT id_item,id_tarea FROM item_checklist WHERE id_item=ANY($1::int[]) FOR SHARE', [fueraDelCatalogo])).rows;
        if (existentes.some(item => item.id_tarea !== detalle.id_tarea)) invalido('La comprobacion no pertenece a esta tarea');
        datosOperacion = {...datosOperacion, respuestas: datosOperacion.respuestas.map(respuesta =>
            fueraDelCatalogo.includes(respuesta.id_item) && !existentes.some(item => item.id_item === respuesta.id_item)
                ? {...respuesta, id_item: null} : respuesta)};
    }
    const copiadas = anterior ? (await client.query('SELECT id_item,pregunta FROM respuesta_checklist WHERE id_hoja_servicio=$1 ORDER BY id_respuesta', [anterior.id_hoja_servicio])).rows : items;
    if (copiadas.some(item => !datosOperacion.respuestas.some(respuesta => respuesta.id_item === item.id_item && respuesta.pregunta === item.pregunta))) invalido('Conserva las comprobaciones originales; si alguna no corresponde, indica No aplica');
    if (datosOperacion.respuestas.some(respuesta => respuesta.id_item != null && !copiadas.some(item => item.id_item === respuesta.id_item) && !items.some(item => item.id_item === respuesta.id_item))) invalido('La comprobacion no pertenece a esta tarea');
    if (datosOperacion.estado === 'Completada' && datosOperacion.respuestas.some(registro => registro.estado === 'Pendiente')) invalido('Resuelve todas las comprobaciones antes de completar');
    const consumidos = anterior ? (await client.query(`SELECT m.id_movimiento_origen, SUM(m.cantidad-COALESCE((SELECT SUM(ABS(v.cantidad)) FROM movimiento_cardex v
        WHERE v.id_movimiento_revertido=m.id_movimiento AND v.tipo_movimiento='REVERSA'),0)) AS cantidad
        FROM material_utilizado mu JOIN movimiento_cardex m ON m.id_movimiento=mu.id_movimiento_egreso
        WHERE mu.id_hoja_servicio=$1 GROUP BY m.id_movimiento_origen`, [anterior.id_hoja_servicio])).rows : [];
    if (consumidos.some(consumoConfirmado => escalar(datosOperacion.materiales.find(material => material.id_movimiento_asignacion === consumoConfirmado.id_movimiento_origen)?.cantidad || '0', 3) < escalar(consumoConfirmado.cantidad, 3))) throw new ErrorHttp(409, 'No puedes reducir un consumo confirmado; corrige su movimiento mediante reversa');
    // El formulario envia totales de la hoja; solo la diferencia genera nuevos egresos.
    const materiales = datosOperacion.materiales.map(material => ({...material, cantidad: decimal(escalar(material.cantidad, 3) - escalar(consumidos.find(consumoConfirmado => consumoConfirmado.id_movimiento_origen === material.id_movimiento_asignacion)?.cantidad || '0', 3), 3)})).filter(movimiento => escalar(movimiento.cantidad, 3) > 0n);
    if (obra.sin_materiales && materiales.length) throw new ErrorHttp(409, 'La obra está declarada sin materiales. Solicita al supervisor que actualice la obra y descarga los datos antes de registrar consumos');
    datosOperacion = {...datosOperacion, materiales};
    const origenes = datosOperacion.materiales.length ? (await client.query(`SELECT m.* FROM movimiento_cardex m JOIN recepcion_material r USING(id_recepcion)
        WHERE m.id_movimiento=ANY($1::int[]) AND m.tipo_movimiento='USO_INTERNO' AND r.id_usuario_receptor=$2`, [datosOperacion.materiales.map(material => material.id_movimiento_asignacion), usuario])).rows : [];
    if (origenes.length !== datosOperacion.materiales.length) throw new ErrorHttp(403, 'Solo puedes consumir tus propias asignaciones');
    const articulos = new Map();
    // Todos los consumos bloquean artículos en el mismo orden que otros consumos Gamma.
    for (const id of [...new Set(origenes.map(movimiento => movimiento.id_articulo))].sort((a, b) => a - b)) {
        const articulo = (await client.query('SELECT * FROM articulo WHERE id_articulo=$1 FOR UPDATE', [id])).rows[0];
        if (!articulo || !articulo.activo) throw new ErrorHttp(409, 'El artículo ya no está disponible');
        articulos.set(id, articulo);
    }
    for (const id of [...new Set(origenes.map(movimiento => movimiento.id_recepcion))].sort((a, b) => a - b)) {
        const recepcion = (await client.query('SELECT * FROM recepcion_material WHERE id_recepcion=$1 AND id_usuario_receptor=$2 FOR SHARE', [id, usuario])).rows[0];
        if (!recepcion || !recepcion.firma) throw new ErrorHttp(409, 'Firma la recepción antes de utilizar sus materiales');
    }
    const hoja = anterior || (await client.query(`INSERT INTO hoja_de_servicio (id_detalle_presupuesto,id_usuario,fecha_servicio,horas_trabajadas,estado,id_operacion_offline,numero_unidad)
        VALUES ($1,$2,($3::date::timestamp AT TIME ZONE 'America/Santiago'),$4,$5,$6,$7) RETURNING id_hoja_servicio`, [datosOperacion.id_detalle_presupuesto, usuario, datosOperacion.fecha_servicio, datosOperacion.horas_trabajadas, datosOperacion.estado, uuid, numeroUnidad])).rows[0];
    if (anterior) await client.query("UPDATE hoja_de_servicio SET fecha_servicio=($2::date::timestamp AT TIME ZONE 'America/Santiago'),horas_trabajadas=$3,estado=$4,id_operacion_offline=$5 WHERE id_hoja_servicio=$1", [hoja.id_hoja_servicio, datosOperacion.fecha_servicio, datosOperacion.horas_trabajadas, datosOperacion.estado, uuid]);
    await client.query('DELETE FROM respuesta_checklist WHERE id_hoja_servicio=$1', [hoja.id_hoja_servicio]);
    for (const respuesta of datosOperacion.respuestas) await client.query('INSERT INTO respuesta_checklist (id_hoja_servicio,id_item,pregunta,estado,observacion) VALUES ($1,$2,$3,$4,$5)', [hoja.id_hoja_servicio, respuesta.id_item, respuesta.pregunta, respuesta.estado, respuesta.observacion || null]);
    for (const [indice, material] of datosOperacion.materiales.entries()) {
        const original = origenes.find(asignacion => asignacion.id_movimiento === material.id_movimiento_asignacion);
        const historia = (await client.query('SELECT * FROM movimiento_cardex WHERE id_articulo=$1', [original.id_articulo])).rows;
        if (escalar(material.cantidad, 3) > restante(original, analizar(historia))) throw new ErrorHttp(409, 'La cantidad supera el saldo de la asignación');
        const articulo = articulos.get(original.id_articulo);
        const saldo = calcular(articulo, {tipo_movimiento: 'EGRESO', cantidad: material.cantidad}, {original});
        await client.query('UPDATE articulo SET stock_actual=$2,precio_pmp=$3,stock_comprometido=$4 WHERE id_articulo=$1', [articulo.id_articulo, saldo.stock_actual, saldo.precio_pmp, saldo.stock_comprometido]);
        Object.assign(articulo, saldo);
        const egreso = (await client.query(`INSERT INTO movimiento_cardex (id_articulo,id_usuario,tipo_movimiento,cantidad,costo_unitario,id_obra,precio_lista_vigente,id_movimiento_origen,justificacion)
            VALUES ($1,$2,'EGRESO',$3,$4,$5,$6,$7,$8) RETURNING id_movimiento`, [articulo.id_articulo, usuario, material.cantidad, saldo.costo_unitario, datosOperacion.id_obra, articulo.precio_lista, original.id_movimiento,`Hoja de servicio ${hoja.id_hoja_servicio}`])).rows[0];
        await client.query('INSERT INTO material_utilizado (id_hoja_servicio,id_movimiento_egreso,id_operacion_offline) VALUES ($1,$2,$3)', [hoja.id_hoja_servicio, egreso.id_movimiento,`${uuid}:${indice}`]);
    }
    return hoja.id_hoja_servicio;
}
// Identifica reenvíos por UUID y huella; guarda efectos, confirmación y auditoría en la misma transacción.
async function sincronizar(entrada, idUsuario) {
    const operacion = validar(entrada), usuario = idPositivo(idUsuario);
    const huellaDatos = createHash('sha256').update(JSON.stringify(canonical({tipo: operacion.tipo, datos: operacion.datos}))).digest('hex');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [operacion.id_operacion_offline]);
        const previa = (await client.query(`SELECT id_usuario,huella_datos,respuesta FROM operacion_sincronizada WHERE id_operacion=$1`, [operacion.id_operacion_offline])).rows[0];
        if (previa) {
            if (previa.id_usuario !== usuario || previa.huella_datos !== huellaDatos) throw new ErrorHttp(409, 'El identificador ya corresponde a otra operación');
            await client.query('COMMIT');
            return {...previa.respuesta, repetida: true};
        }
        const datosOperacion = operacion.datos;
        let id, tabla;
        if (operacion.tipo === 'HOJA') {
            id = await guardarHoja(client, datosOperacion, usuario, operacion.id_operacion_offline);
            tabla = 'hoja_de_servicio';
        } else if (operacion.tipo === 'CIERRE') {
            const obra = await obraPropia(client, datosOperacion.id_obra, usuario);
            const previas = await client.query("SELECT id_hoja_servicio FROM hoja_de_servicio h JOIN detalle_presupuesto d USING(id_detalle_presupuesto) JOIN obra o USING(id_presupuesto) WHERE o.id_obra=$1 AND h.estado='Completada' LIMIT 1", [datosOperacion.id_obra]);
            if (!previas.rows.length) throw new ErrorHttp(409, 'Completa una hoja de servicio antes de finalizar la obra');
            // Los cierres antiguos podían incluir trabajo adicional: no se descarta.
            if (datosOperacion.materiales?.length || datosOperacion.respuestas?.length || escalar(datosOperacion.horas_trabajadas || '0', 2) > 0n) {
                await guardarHoja(client, datosOperacion, usuario, operacion.id_operacion_offline);
            }
            // La firma validada llega en esta operación y se guarda en la misma transacción.
            await comprobarCierre(client, {...obra, firma_conformidad: datosOperacion.firma_conformidad || datosOperacion.firma_cliente_base64});
            // Terreno entrega el trabajo; el cierre definitivo corresponde al ERP.
            await client.query("UPDATE obra SET firma_conformidad=$2 WHERE id_obra=$1", [datosOperacion.id_obra, datosOperacion.firma_conformidad || datosOperacion.firma_cliente_base64]);
            id = datosOperacion.id_obra;
            tabla = 'obra';
            await registrarAuditoria(client, {
                id_usuario: usuario,
                tabla_afectada: 'obra',
                id_registro_afectado: datosOperacion.id_obra,
                accion: 'ENVIAR_REVISION',
                valores_anteriores: {estado: obra.estado},
                valores_nuevos: {estado: obra.estado, revision_pendiente: true}
            });
        } else if (operacion.tipo === 'PRESUPUESTO') {
            const obra = await obraPropia(client, datosOperacion.id_obra, usuario, 'PRESUPUESTO');
            if (datosOperacion.detalles) {
                const categoria = await client.query('SELECT id_categoria_servicio FROM categoria_servicio WHERE id_categoria_servicio=$1 FOR KEY SHARE', [datosOperacion.id_categoria_servicio]);
                if (!categoria.rows.length) invalido('La categoria ya no existe');
                const tareas = (await client.query('SELECT * FROM tarea_servicio WHERE id_tarea=ANY($1::int[]) ORDER BY id_tarea FOR SHARE', [datosOperacion.detalles.map(linea => linea.id_tarea).sort((a, b) => a - b)])).rows;
                for (const linea of datosOperacion.detalles) {
                    const tarea = tareas.find(tareaCatalogo => tareaCatalogo.id_tarea === linea.id_tarea);
                    if (!tarea || !tarea.activo || tarea.id_categoria_servicio !== datosOperacion.id_categoria_servicio) invalido('Revisa las tareas disponibles de la categoria');
                    linea.descripcion = linea.descripcion ?? tarea.nombre_tarea;
                }
                id = (await client.query(`INSERT INTO presupuesto (id_cliente,monto_total,estado,origen,id_operacion_offline,id_categoria_servicio)
                    VALUES ($1,$2,'Pendiente','Terreno',$3,$4) RETURNING id_presupuesto`, [obra.id_cliente, datosOperacion.monto_total, operacion.id_operacion_offline, datosOperacion.id_categoria_servicio])).rows[0].id_presupuesto;
                for (const linea of datosOperacion.detalles) await client.query(`INSERT INTO detalle_presupuesto (id_presupuesto,id_tarea,descripcion,cantidad,precio_neto_unitario)
                    VALUES ($1,$2,$3,$4,$5)`, [id, linea.id_tarea, linea.descripcion, linea.cantidad, linea.precio_neto_unitario]);
            } else {
                // Compatibilidad con operaciones manuales guardadas antes del catalogo offline.
                id = (await client.query(`INSERT INTO presupuesto (id_cliente,monto_total,estado,origen,id_operacion_offline)
                    VALUES ($1,$2,'Pendiente','Terreno',$3) RETURNING id_presupuesto`, [obra.id_cliente, datosOperacion.monto_total, operacion.id_operacion_offline])).rows[0].id_presupuesto;
            }
            tabla = 'presupuesto';
        } else {
            const recepcion = (await client.query('SELECT * FROM recepcion_material WHERE id_recepcion=$1 AND id_usuario_receptor=$2 FOR UPDATE', [datosOperacion.id_recepcion, usuario])).rows[0];
            if (!recepcion) throw new ErrorHttp(403, 'La recepción no pertenece a tu usuario');
            if (recepcion.firma) throw new ErrorHttp(409, 'La recepción ya fue firmada');
            await client.query('UPDATE recepcion_material SET firma=$2,fecha_firma=now() WHERE id_recepcion=$1', [datosOperacion.id_recepcion, datosOperacion.firma]);
            id = datosOperacion.id_recepcion;
            tabla = 'recepcion_material';
        }
        const respuesta = {
            tipo: operacion.tipo,
            id_registro: id,
            ...(operacion.tipo === 'CIERRE' ? {id_obra: datosOperacion.id_obra, estado: 'En proceso', revision_pendiente: true} : {})
        };
        // La confirmacion y sus efectos se guardan juntos; auditoria solo conserva trazabilidad.
        await client.query(`INSERT INTO operacion_sincronizada
            (id_operacion,id_usuario,tipo_operacion,huella_datos,respuesta,id_obra)
            VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
            [operacion.id_operacion_offline, usuario, operacion.tipo, huellaDatos, JSON.stringify(respuesta), datosOperacion.id_obra || null]);
        await registrarAuditoria(client, {
            id_usuario: usuario,
            tabla_afectada: tabla,
            id_registro_afectado: id,
            accion: 'GAMMA_SINCRONIZAR',
            valores_nuevos: {id_operacion_offline: operacion.id_operacion_offline, solicitud_digest: huellaDatos, id_obra: datosOperacion.id_obra || null, respuesta}
        });
        await client.query('COMMIT');
        return respuesta;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}

// Prepara las obras del técnico, catálogos, hojas y asignaciones para continuar trabajando sin conexión.
async function descargar(idUsuario) {
    const usuario = idPositivo(idUsuario);
    const obras = (await pool.query(`SELECT o.id_obra,o.nombre_obra,o.id_presupuesto,p.id_categoria_servicio,o.id_tecnico,
        o.estado,o.sin_materiales,o.fecha_creacion,o.fecha_cierre,p.id_cliente,c.razon_social,c.rut_cliente FROM obra o
        JOIN presupuesto p USING(id_presupuesto) JOIN cliente c USING(id_cliente) WHERE o.id_tecnico=$1 AND o.estado <> 'Finalizada' AND o.firma_conformidad IS NULL ORDER BY o.id_obra`, [usuario])).rows;
    const categorias = (await pool.query('SELECT id_categoria_servicio,nombre_servicio FROM categoria_servicio ORDER BY nombre_servicio')).rows;
    const tareas = (await pool.query('SELECT id_tarea,id_categoria_servicio,nombre_tarea,precio_neto FROM tarea_servicio WHERE activo=true ORDER BY nombre_tarea,id_tarea')).rows;
    const detalles = (await pool.query('SELECT d.* FROM detalle_presupuesto d WHERE d.id_presupuesto=ANY($1::int[]) ORDER BY d.id_detalle_presupuesto', [obras.map(obra => obra.id_presupuesto)])).rows;
    for (const obra of obras) {
        obra.nombre_servicio = categorias.find(categoria => categoria.id_categoria_servicio === obra.id_categoria_servicio)?.nombre_servicio;
        obra.tareas = detalles.filter(detallePresupuesto => detallePresupuesto.id_presupuesto === obra.id_presupuesto);
    }
    const recepciones = (await pool.query('SELECT id_recepcion,fecha_firma,(firma IS NOT NULL) AS firmada FROM recepcion_material WHERE id_usuario_receptor=$1 ORDER BY id_recepcion', [usuario])).rows;
    const movimientos = (await pool.query(`SELECT m.*,a.codigo_interno,a.nombre,a.unidad_medida,o.nombre_obra FROM movimiento_cardex m JOIN articulo a USING(id_articulo)
        LEFT JOIN obra o ON o.id_obra=m.id_obra
        WHERE m.id_articulo IN (SELECT x.id_articulo FROM movimiento_cardex x JOIN recepcion_material r USING(id_recepcion) WHERE r.id_usuario_receptor=$1)`, [usuario])).rows;
    const resumen = analizar(movimientos), propias = new Set(recepciones.map(recepcion => recepcion.id_recepcion));
    const entregas = movimientos.filter(movimiento => movimiento.tipo_movimiento === 'USO_INTERNO' && propias.has(movimiento.id_recepcion)).map(movimiento => ({
        id_movimiento: movimiento.id_movimiento,
        id_movimiento_asignacion: movimiento.id_movimiento,
        id_recepcion: movimiento.id_recepcion,
        id_articulo: movimiento.id_articulo,
        codigo_interno: movimiento.codigo_interno,
        nombre: movimiento.nombre,
        unidad_medida: movimiento.unidad_medida,
        cantidad: movimiento.cantidad,
        cantidad_disponible: decimal(restante(movimiento, resumen), 3),
        firmada: recepciones.find(recepcion => recepcion.id_recepcion === movimiento.id_recepcion).firmada
    }));
    const asignaciones = entregas.filter(movimiento => escalar(movimiento.cantidad_disponible, 3) > 0n);
    // Los egresos directos se firman, pero nunca se ofrecen para consumir nuevamente.
    const directas = movimientos.filter(movimiento => movimiento.tipo_movimiento === 'EGRESO' && propias.has(movimiento.id_recepcion)).map(movimiento => ({
        id_movimiento: movimiento.id_movimiento,
        id_recepcion: movimiento.id_recepcion,
        id_articulo: movimiento.id_articulo,
        tipo_movimiento: movimiento.tipo_movimiento,
        id_obra: movimiento.id_obra,
        nombre_obra: movimiento.nombre_obra,
        nombre: movimiento.nombre,
        unidad_medida: movimiento.unidad_medida,
        cantidad: movimiento.cantidad,
    }));
    const recibidos = [...entregas.map(movimiento => ({...movimiento, tipo_movimiento: 'USO_INTERNO'})), ...directas];
    for (const recepcion of recepciones) recepcion.movimientos = recibidos.filter(movimiento => movimiento.id_recepcion === recepcion.id_recepcion);
    const items = (await pool.query(`SELECT i.* FROM item_checklist i WHERE i.id_tarea=ANY($1::int[]) ORDER BY i.id_item`, [[...new Set(detalles.map(detallePresupuesto => detallePresupuesto.id_tarea))]])).rows;
    const hojas = (await pool.query(`SELECT h.*,o.id_obra,
        COALESCE((SELECT json_agg(r ORDER BY r.id_respuesta) FROM respuesta_checklist r WHERE r.id_hoja_servicio=h.id_hoja_servicio),'[]'::json) AS respuestas,
        COALESCE((SELECT json_agg(c) FROM (SELECT m.id_movimiento_origen AS id_movimiento_asignacion,
            SUM(m.cantidad-COALESCE((SELECT SUM(ABS(v.cantidad)) FROM movimiento_cardex v WHERE v.id_movimiento_revertido=m.id_movimiento AND v.tipo_movimiento='REVERSA'),0)) AS cantidad
            FROM material_utilizado mu JOIN movimiento_cardex m ON m.id_movimiento=mu.id_movimiento_egreso
            WHERE mu.id_hoja_servicio=h.id_hoja_servicio GROUP BY m.id_movimiento_origen) c),'[]'::json) AS materiales
        FROM hoja_de_servicio h JOIN detalle_presupuesto d USING(id_detalle_presupuesto) JOIN obra o USING(id_presupuesto)
        WHERE o.id_tecnico=$1 AND o.estado <> 'Finalizada' AND o.firma_conformidad IS NULL ORDER BY h.id_hoja_servicio DESC`, [usuario])).rows;
    const presupuestos = (await pool.query(`SELECT p.*,s.id_obra FROM presupuesto p JOIN operacion_sincronizada s
        ON s.id_operacion::text=p.id_operacion_offline AND s.tipo_operacion='PRESUPUESTO'
        JOIN obra o ON o.id_obra=s.id_obra
        WHERE s.id_usuario=$1 AND o.estado <> 'Finalizada' AND o.firma_conformidad IS NULL
        ORDER BY p.id_presupuesto DESC`, [usuario])).rows;
    return {obras, recepciones, asignaciones, items, hojas, presupuestos, categorias, tareas, actualizado_en: new Date().toISOString()};
}
module.exports = { descargar, sincronizar };
