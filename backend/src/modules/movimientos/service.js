// Movimientos del Cardex, asignaciones, reversas y valorización de existencias.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const { decimal } = require('../../utils/decimales');
const { uuidValido } = require('../../utils/validaciones');
const { isDeepStrictEqual } = require('node:util');
const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const config = require('../../config');
const { idPositivo, texto, comprobarErrores, filtrosListado } = require('../../utils/catalogos');
const { registrarAuditoria } = require('../auditoria/service');
const { comprobarObraNoFacturada } = require('../../utils/bloqueoFacturacion');

const tiposImplementados = ['INGRESO', 'EGRESO', 'MERMA', 'AJUSTE', 'USO_INTERNO', 'DEVOLUCION_PROVEEDOR', 'REVERSA'];
// Convierte un decimal validado en entero escalado para calcular cantidades y costos sin coma flotante.
function numero(valor, precision, enteros, permiteNegativo = false) {
    if (!['number', 'string'].includes(typeof valor)) return null;
    const patron = new RegExp(`^${permiteNegativo ? '-?' : ''}\\d{1,${enteros}}(?:\\.\\d{1,${precision}})?$`);
    if (!patron.test(String(valor))) return null;
    const negativo = String(valor).startsWith('-');
    const [entero, fraccion = ''] = String(valor).replace(/^-/, '').split('.');
    const valorEscalado = BigInt(entero) * 10n ** BigInt(precision) + BigInt(fraccion.padEnd(precision, '0'));
    return negativo ? - valorEscalado : valorEscalado;
}
// Normaliza la solicitud según el tipo de movimiento; los saldos y costos derivados los decide el servidor.
function validar(datos) {
    const errores = {};
    const tipo = datos.tipo_movimiento;
    if (!tiposImplementados.includes(tipo)) errores.tipo_movimiento = 'Tipo de movimiento no permitido';
    const cantidad = numero(datos.cantidad, 3, 9, tipo === 'AJUSTE');
    if (cantidad === null || cantidad === 0n) errores.cantidad = 'Ingresa una cantidad válida, distinta de cero y con hasta tres decimales';
    const costo = tipo === 'INGRESO' ? numero(datos.costo_unitario, 4, 10) : null;
    if (tipo === 'INGRESO' && costo === null) errores.costo_unitario = 'Ingresa un costo neto no negativo con hasta cuatro decimales';
    const justificacion = texto(datos.justificacion, 'justificacion', 2000, errores);
    let obra = null, receptor = null;
    let inventario;
    if (tipo === 'AJUSTE') {
        try {
            inventario = idPositivo(datos.id_inventario);
        } catch {
            errores.id_inventario = 'Abre el ajuste desde el último conteo finalizado del artículo';
        }
    } else if (Object.hasOwn(datos, 'id_inventario')) errores.id_inventario = 'El conteo solo corresponde a un ajuste';
    if (tipo === 'MERMA' && datos.id_obra != null && datos.id_obra !== '') errores.id_obra = 'La merma corresponde a materiales de bodega y no se asocia a una obra';
    if (tipo === 'EGRESO') {
        try {
            obra = idPositivo(datos.id_obra);
        } catch {
            errores.id_obra = 'Selecciona una obra válida';
        }
    }
    if (tipo === 'USO_INTERNO') {
        try {
            receptor = idPositivo(datos.id_usuario_receptor);
        } catch {
            errores.id_usuario_receptor = 'Selecciona el responsable de recepción';
        }
    }
    let origen = null, revertido = null;
    if (datos.id_movimiento_origen != null && datos.id_movimiento_origen !== '') {
        if (tipo !== 'DEVOLUCION_PROVEEDOR') errores.id_movimiento_origen = 'Referencia no permitida para este tipo';
        try {
            origen = idPositivo(datos.id_movimiento_origen);
        } catch {
            errores.id_movimiento_origen = 'Selecciona un movimiento de origen';
        }
    }
    if (tipo === 'DEVOLUCION_PROVEEDOR' && origen === null) errores.id_movimiento_origen = 'Selecciona el ingreso original';
    if (tipo === 'REVERSA') {
        try {
            revertido = idPositivo(datos.id_movimiento_revertido);
        } catch {
            errores.id_movimiento_revertido = 'Selecciona el movimiento original';
        }
    } else if (Object.hasOwn(datos, 'id_movimiento_revertido')) errores.id_movimiento_revertido = 'Solo se utiliza para una reversa';
    if (!uuidValido(datos.id_operacion)) errores.id_operacion = 'Identificador de operación inválido';
    for (const campo of ['stock_actual', 'stock_comprometido', 'precio_pmp', 'precio_lista_vigente', 'id_documento', 'id_recepcion', 'id_detalle_documento', 'id_detalle_inventario']) {
        if (Object.hasOwn(datos, campo)) errores[campo] = 'Este dato lo determina el servidor o corresponde a otro flujo';
    }
    comprobarErrores(errores);
    return {
        tipo_movimiento: tipo,
        cantidad: decimal(cantidad, 3),
        costo_unitario: costo === null ? null: decimal(costo, 4),
        justificacion,
        id_obra: obra,
        id_usuario_receptor: receptor,
        id_movimiento_origen: origen,
        id_movimiento_revertido: revertido,
        id_operacion: datos.id_operacion.toLowerCase(),
        ...(tipo === 'AJUSTE' ? {id_inventario: inventario}: {})
    };
}

// Se reutiliza con el alias d del detalle. Las reversas liberan lo ajustado, sin borrar historia.
const totalAjustadoConteoSql =`(SELECT COALESCE(SUM(m.cantidad-SIGN(m.cantidad)*COALESCE(
    (SELECT SUM(ABS(v.cantidad)) FROM movimiento_cardex v
     WHERE v.id_movimiento_revertido=m.id_movimiento AND v.tipo_movimiento='REVERSA'),0)),0)
    FROM movimiento_cardex m WHERE m.id_detalle_inventario=d.id_detalle_inventario
    AND m.id_articulo=d.id_articulo AND m.tipo_movimiento='AJUSTE')`;

// Consulta el último cierre que incluye al artículo; los números siempre vienen de PostgreSQL.
async function referenciaConteo(idArticulo, idInventario, conexion = pool) {
    const id = idPositivo(idArticulo), inventario = idPositivo(idInventario);
    const resultadoConsulta = await conexion.query(`SELECT i.id_inventario,d.id_detalle_inventario,d.stock_sistema,d.stock_fisico,
        (d.stock_fisico-d.stock_sistema)::numeric(12,3) AS diferencia,
        ${totalAjustadoConteoSql}::numeric(12,3) AS total_ajustado,
        (d.stock_fisico-d.stock_sistema-${totalAjustadoConteoSql})::numeric(12,3) AS diferencia_pendiente,
        cierre.fecha_finalizacion,a.stock_actual,a.stock_comprometido,
        (a.stock_actual-a.stock_comprometido)::numeric(12,3) AS stock_disponible
        FROM detalle_inventario_fisico d JOIN inventario_fisico i USING(id_inventario)
        JOIN articulo a ON a.id_articulo=d.id_articulo
        LEFT JOIN LATERAL (SELECT MAX(fecha_hora) AS fecha_finalizacion FROM registro_auditoria
            WHERE tabla_afectada='inventario_fisico' AND id_registro_afectado=i.id_inventario
            AND accion='FINALIZAR_INVENTARIO') cierre ON TRUE
        WHERE d.id_articulo=$1 AND i.estado='Finalizado'
        ORDER BY COALESCE(cierre.fecha_finalizacion,i.fecha_conteo) DESC,i.id_inventario DESC LIMIT 1`, [id]);
    const conteo = resultadoConsulta.rows[0];
    if (!conteo || Number(conteo.id_inventario) !== inventario) throw new ErrorHttp(409, 'El ajuste debe partir del último conteo finalizado de este artículo. Vuelve a Inventario físico');
    if (Number(conteo.diferencia) === 0) throw new ErrorHttp(409, 'El conteo no tiene diferencia que ajustar');
    return conteo;
}
function validarCantidadAjuste(valor, conteo) {
    const cantidad = numero(valor, 3, 9, true), pendiente = numero(conteo.diferencia_pendiente, 3, 9, true);
    const diferencia = numero(conteo.diferencia, 3, 9, true);
    if (pendiente === null || diferencia === null || cantidad === null) throw new ErrorHttp(409, 'No se pudo comprobar la diferencia pendiente del conteo');
    if (pendiente === 0n) throw new ErrorHttp(409, 'La diferencia de este conteo ya está ajustada');
    if ((pendiente > 0n) !== (diferencia > 0n)) throw new ErrorHttp(409, 'Los ajustes anteriores superan la diferencia. Revisa sus reversas antes de continuar');
    if (cantidad === 0n || (cantidad > 0n) !== (pendiente > 0n) || absoluto(cantidad) > absoluto(pendiente)) {
        throw new ErrorHttp(409,`El ajuste debe tener el mismo sentido y no superar la diferencia pendiente (${decimal(pendiente, 3)})`);
    }
}
// Obtiene la magnitud de una cantidad escalada, independientemente del signo del movimiento.
function absoluto(cantidadEscalada) {
    return cantidadEscalada < 0n ? - cantidadEscalada: cantidadEscalada;
}
// Calcula lo reversible, devuelto y consumido sin modificar el historial original.
function analizar(historial) {
    const reversas = new Map(), consumos = new Map(), devoluciones = new Map();
    for (const movimiento of historial) if (movimiento.tipo_movimiento === 'REVERSA') reversas.set(movimiento.id_movimiento_revertido, (reversas.get(movimiento.id_movimiento_revertido) || 0n) + absoluto(numero(movimiento.cantidad, 3, 9, true)));
    for (const movimiento of historial) {
        const neto = absoluto(numero(movimiento.cantidad, 3, 9, true)) - (reversas.get(movimiento.id_movimiento) || 0n);
        if (movimiento.tipo_movimiento === 'EGRESO' && movimiento.id_movimiento_origen) consumos.set(movimiento.id_movimiento_origen, (consumos.get(movimiento.id_movimiento_origen) || 0n) + neto);
        if (movimiento.tipo_movimiento === 'DEVOLUCION_PROVEEDOR' && movimiento.id_movimiento_origen) devoluciones.set(movimiento.id_movimiento_origen, (devoluciones.get(movimiento.id_movimiento_origen) || 0n) + neto);
    }
    return { reversas, consumos, devoluciones };
}
function restante(original, resumen) {
    let saldo = absoluto(numero(original.cantidad, 3, 9, true)) - (resumen.reversas.get(original.id_movimiento) || 0n);
    if (original.tipo_movimiento === 'INGRESO') saldo -= resumen.devoluciones.get(original.id_movimiento) || 0n;
    if (original.tipo_movimiento === 'USO_INTERNO') saldo -= resumen.consumos.get(original.id_movimiento) || 0n;
    return saldo;
}
// Cantidades y costos se calculan con enteros para evitar errores de coma flotante.
function calcular(articulo, solicitud, contexto = {}) {
    const stock = numero(articulo.stock_actual, 3, 9);
    const comprometido = numero(articulo.stock_comprometido, 3, 9);
    const promedio = numero(articulo.precio_pmp, 4, 10);
    const cantidad = numero(solicitud.cantidad, 3, 9, true);
    if (stock === null || comprometido === null || promedio === null || comprometido > stock) throw new ErrorHttp(409, 'El saldo del artículo requiere revisión');
    if (articulo.unidad_medida === 'UN' && cantidad % 1000n !== 0n) throw new ErrorHttp(400, 'Hay datos inválidos', {cantidad: 'Este artículo se registra en unidades enteras'});
    const tipo = solicitud.tipo_movimiento, original = contexto.original;
    let delta = cantidad, reserva = 0n, costo = promedio, ponderar = false;
    if (tipo === 'INGRESO') {
        costo = numero(solicitud.costo_unitario, 4, 10);
        ponderar = true;
    }
    if (['EGRESO', 'MERMA', 'DEVOLUCION_PROVEEDOR'].includes(tipo)) delta = - cantidad;
    if (tipo === 'USO_INTERNO') {
        delta = 0n;
        reserva = cantidad;
    }
    if (tipo === 'EGRESO' && original) reserva = - cantidad;
    if (tipo === 'DEVOLUCION_PROVEEDOR') {
        costo = numero(original.costo_unitario, 4, 10);
        ponderar = true;
    }
    if (tipo === 'REVERSA') {
        costo = numero(original.costo_unitario, 4, 10);
        if (original.tipo_movimiento === 'USO_INTERNO') {
            delta = 0n;
            reserva = - cantidad;
        }
        else {
            const salida = ['EGRESO', 'MERMA', 'DEVOLUCION_PROVEEDOR'].includes(original.tipo_movimiento)
                || (original.tipo_movimiento === 'AJUSTE' && numero(original.cantidad, 3, 9, true) < 0n);
            delta = salida ? cantidad: - cantidad;
            if (original.tipo_movimiento === 'EGRESO' && original.id_movimiento_origen) reserva = cantidad;
            ponderar = original.tipo_movimiento !== 'AJUSTE';
        }
    }
    const nuevo = stock + delta, nuevaReserva = comprometido + reserva;
    if (nuevo < 0n || nuevaReserva < 0n || nuevo < nuevaReserva) throw new ErrorHttp(409, 'La cantidad supera las existencias o asignaciones disponibles');
    if (nuevo > 999999999999n || nuevaReserva > 999999999999n) throw new ErrorHttp(400, 'La cantidad supera el máximo de existencias');
    let nuevoPromedio = promedio;
    if (ponderar) {
        const valor = stock * promedio + delta * costo;
        if (valor < 0n && nuevo > 0n) throw new ErrorHttp(409, 'La corrección dejaría una valoración negativa; revisa los costos y movimientos posteriores');
        nuevoPromedio = nuevo === 0n ? 0n: (valor + nuevo / 2n) / nuevo;
        if (nuevoPromedio > 99999999999999n) throw new ErrorHttp(400, 'El costo promedio supera el máximo admitido');
    }
    const cantidadMovimiento = tipo === 'REVERSA' ? (delta === 0n ? reserva: delta): cantidad;
    return {
        stock_actual: decimal(nuevo, 3),
        stock_comprometido: decimal(nuevaReserva, 3),
        precio_pmp: decimal(nuevoPromedio, 4),
        costo_unitario: decimal(costo, 4),
        cantidad_movimiento: decimal(cantidadMovimiento, 3)
    };
}
// Recorre las referencias hasta el detalle de compra, también para reversas de devoluciones.
async function documentoOrigen(conexion, idMovimiento, idArticulo) {
    const resultadoConsulta = await conexion.query(`WITH RECURSIVE cadena AS (
        SELECT m.id_movimiento,m.id_articulo,m.id_detalle_documento,m.id_movimiento_origen,m.id_movimiento_revertido,
            ARRAY[m.id_movimiento] AS visitados FROM movimiento_cardex m WHERE m.id_movimiento=$1 AND m.id_articulo=$2
        UNION ALL
        SELECT m.id_movimiento,m.id_articulo,m.id_detalle_documento,m.id_movimiento_origen,m.id_movimiento_revertido,
            c.visitados||m.id_movimiento FROM cadena c JOIN movimiento_cardex m
            ON m.id_movimiento=COALESCE(c.id_movimiento_revertido,c.id_movimiento_origen) AND m.id_articulo=c.id_articulo
        WHERE c.id_detalle_documento IS NULL AND NOT m.id_movimiento=ANY(c.visitados)
    ) SELECT l.id_documento FROM cadena c JOIN detalle_documento l ON l.id_detalle_documento=c.id_detalle_documento LIMIT 1`, [idMovimiento, idArticulo]);
    return resultadoConsulta.rows[0]?.id_documento || null;
}
// Recupera movimientos y sigue sus referencias para mostrar el documento de compra de origen.
async function historialCon(conexion, id) {
    const filas = (await conexion.query(`SELECT m.*,r.id_usuario_receptor,u.nombres AS receptor_nombres,u.apellidos AS receptor_apellidos,
        l.id_documento AS id_documento_respaldo,d.id_proveedor,d.folio AS documento_folio,p.razon_social AS proveedor
        FROM movimiento_cardex m LEFT JOIN recepcion_material r ON r.id_recepcion=m.id_recepcion
        LEFT JOIN usuario u ON u.id_usuario=r.id_usuario_receptor
        LEFT JOIN detalle_documento l ON l.id_detalle_documento=m.id_detalle_documento
        LEFT JOIN documento_tributario d ON d.id_documento=l.id_documento
        LEFT JOIN proveedor p ON p.id_proveedor=d.id_proveedor
        WHERE m.id_articulo=$1 ORDER BY m.fecha_hora DESC,m.id_movimiento DESC`, [id])).rows;
    const indice = new Map(filas.map(movimiento => [movimiento.id_movimiento, movimiento]));
    return filas.map(movimiento => {
        let origen = movimiento;
        const visitados = new Set();
        while (origen && !origen.id_documento_respaldo && !visitados.has(origen.id_movimiento)) {
            visitados.add(origen.id_movimiento);
            origen = indice.get(origen.id_movimiento_revertido || origen.id_movimiento_origen);
        }
        return origen?.id_documento_respaldo ? {
            ...movimiento,
            id_documento_respaldo: origen.id_documento_respaldo,
            id_proveedor: origen.id_proveedor,
            documento_folio: origen.documento_folio,
            proveedor: origen.proveedor
        }: movimiento;
    });
}
// Ofrece movimientos con saldo disponible para una reversa o devolución, según el filtro solicitado.
async function referencias(idArticulo, filtros = {}) {
    const id = idPositivo(idArticulo);
    if (!['REVERSA', 'DEVOLUCION_PROVEEDOR'].includes(filtros.tipo)) throw new ErrorHttp(400, 'Tipo de referencia inválido');
    const {pagina, limite, offset} = filtrosListado(filtros);
    const historia = await historialCon(pool, id), resumen = analizar(historia);
    const elegibles = historia.filter(movimiento => filtros.tipo === 'REVERSA' ? movimiento.tipo_movimiento !== 'REVERSA': movimiento.tipo_movimiento === 'INGRESO' && movimiento.id_proveedor)
        .map(movimiento => ({...movimiento, cantidad_disponible: decimal(restante(movimiento, resumen), 3)})).filter(movimiento => Number(movimiento.cantidad_disponible) > 0)
        .filter(movimiento => !filtros.q || [movimiento.id_movimiento, movimiento.tipo_movimiento, movimiento.receptor_nombres, movimiento.receptor_apellidos, movimiento.proveedor, movimiento.documento_folio].join(' ').toLocaleLowerCase().includes(filtros.q.trim().toLocaleLowerCase()));
    return {registros: elegibles.slice(offset, offset + limite), total: elegibles.length, pagina, limite};
}
// Busca usuarios activos para recibir materiales; el filtro técnico restringe el rol.
async function receptores(filtros = {}) {
    const {pagina, limite, offset, patron} = filtrosListado(filtros);
    const tecnico = filtros.tecnico === 'true';
    const valores = [patron];
    const filtroSql =`u.estado='Activo' AND (u.nombres ILIKE $1 OR u.apellidos ILIKE $1)${tecnico ? ' AND r.nombre_rol=$2': ''}`;
    if (tecnico)valores.push(config.roles.TECNICO);
    const total = await pool.query(`SELECT COUNT(*) AS total FROM usuario u JOIN rol r USING(id_rol) WHERE ${filtroSql}`, valores);
    const filas = await pool.query(`SELECT u.id_usuario,u.nombres,u.apellidos,r.nombre_rol FROM usuario u JOIN rol r USING(id_rol)
        WHERE ${filtroSql} ORDER BY u.nombres,u.apellidos,u.id_usuario LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`, [...valores, limite, offset]);
    return {registros: filas.rows, total: Number(total.rows[0].total), pagina, limite};
}
// Confirma movimiento, stock, PMP y auditoría juntos; reconoce reintentos antes de aplicar cambios.
async function registrar(idArticulo, datos, responsable) {
    const id = idPositivo(idArticulo);
    responsable = idPositivo(responsable);
    const solicitud = validar(datos);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // La auditoría conserva la clave de reintento sin añadir columnas al modelo.
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [solicitud.id_operacion]);
        const previa = await client.query(`SELECT valores_nuevos FROM registro_auditoria
            WHERE accion='REGISTRAR_MOVIMIENTO' AND valores_nuevos->>'id_operacion'=$1 ORDER BY id_auditoria LIMIT 1`, [solicitud.id_operacion]);
        if (previa.rows.length) {
            const anterior = previa.rows[0].valores_nuevos;
            if (anterior.id_articulo !== id || anterior.id_usuario !== responsable || !isDeepStrictEqual(anterior.solicitud, solicitud)) throw new ErrorHttp(409, 'Esta confirmación ya se utilizó con otros datos');
            await client.query('COMMIT');
            return { movimiento: anterior.movimiento, saldo: anterior.saldo, repetida: true };
        }
        let origenPrevio = null;
        const idOrigen = solicitud.id_movimiento_origen || solicitud.id_movimiento_revertido;
        if (idOrigen) {
            const origen = await client.query('SELECT * FROM movimiento_cardex WHERE id_movimiento=$1 AND id_articulo=$2', [idOrigen, id]);
            origenPrevio = origen.rows[0];
            if (!origenPrevio)throw new ErrorHttp(400, 'El movimiento original no pertenece a este artículo');
            const documento = await documentoOrigen(client, idOrigen, id);
            if (documento)await client.query('SELECT id_documento FROM documento_tributario WHERE id_documento=$1 FOR UPDATE', [documento]);
        }
        const obraAfectada = solicitud.tipo_movimiento === 'REVERSA' ? (origenPrevio?.id_obra || null): solicitud.id_obra;
        let tecnicoObra = null;
        if (obraAfectada !== null) {
            // Comparte el bloqueo con otros egresos, pero espera un cambio de estado.
            const obra = await client.query('SELECT id_obra,estado,id_tecnico,sin_materiales FROM obra WHERE id_obra=$1 FOR SHARE', [obraAfectada]);
            if (!obra.rows.length) throw new ErrorHttp(400, 'La obra indicada no existe');
            if (solicitud.tipo_movimiento === 'EGRESO' && obra.rows[0].sin_materiales) throw new ErrorHttp(409, 'La obra está declarada sin materiales. Solicita al supervisor que actualice esa declaración antes de registrar un egreso');
            tecnicoObra = obra.rows[0].id_tecnico;
            await comprobarObraNoFacturada(client, obraAfectada);
            if (solicitud.tipo_movimiento === 'EGRESO' && obra.rows[0].estado !== 'En proceso') {
                throw new ErrorHttp(409, 'La obra debe estar En proceso para registrar un egreso');
            }
        }
        // Evita que otro conteo se finalice entre la comprobación y el ajuste.
        if (solicitud.tipo_movimiento === 'AJUSTE') await client.query('LOCK TABLE inventario_fisico IN SHARE MODE');
        const resultadoConsulta = await client.query('SELECT * FROM articulo WHERE id_articulo=$1 FOR UPDATE', [id]);
        const articulo = resultadoConsulta.rows[0];
        if (!articulo) throw new ErrorHttp(404, 'Artículo no encontrado');
        if (!articulo.activo) throw new ErrorHttp(409, 'No se pueden registrar movimientos de un artículo inactivo');
        const conteoReferencia = solicitud.tipo_movimiento === 'AJUSTE' ? await referenciaConteo(id, solicitud.id_inventario, client) : null;
        if (conteoReferencia) validarCantidadAjuste(solicitud.cantidad, conteoReferencia);
        let original = null, historia = [];
        if (idOrigen) {
            historia = await historialCon(client, id);
            original = historia.find(movimientoHistorial => movimientoHistorial.id_movimiento === idOrigen);
            if (!original)throw new ErrorHttp(400, 'Movimiento de referencia no encontrado');
            const resumen = analizar(historia);
            if (solicitud.tipo_movimiento === 'REVERSA' && original.tipo_movimiento === 'REVERSA')throw new ErrorHttp(400, 'No se puede revertir una reversa');
            if (solicitud.tipo_movimiento === 'REVERSA' && original.tipo_movimiento === 'EGRESO' && original.id_movimiento_origen) {
                // Revertir un consumo vuelve a comprometer material al receptor original.
                const receptor = (await client.query(`SELECT u.estado FROM usuario u
                    JOIN recepcion_material r ON r.id_usuario_receptor=u.id_usuario
                    JOIN movimiento_cardex a ON a.id_recepcion=r.id_recepcion
                    WHERE a.id_movimiento=$1 FOR SHARE OF u`, [original.id_movimiento_origen])).rows[0];
                if (receptor?.estado === 'Anonimizado') throw new ErrorHttp(409, 'No puedes reabrir una asignación de un usuario anonimizado');
            }
            if (solicitud.tipo_movimiento === 'DEVOLUCION_PROVEEDOR' && (original.tipo_movimiento !== 'INGRESO' || !original.id_proveedor))throw new ErrorHttp(400, 'La devolución exige un ingreso con documento de proveedor');
            if (numero(solicitud.cantidad, 3, 9) > restante(original, resumen))throw new ErrorHttp(409, 'La cantidad supera lo que queda disponible en el movimiento original');
        }
        // El egreso directo se entrega al técnico de la obra; no crea otra asignación.
        let idRecepcion = null;
        if (['USO_INTERNO', 'EGRESO'].includes(solicitud.tipo_movimiento)) {
            const receptor = solicitud.tipo_movimiento === 'EGRESO' ? tecnicoObra: solicitud.id_usuario_receptor;
            const usuario = await client.query(`SELECT u.id_usuario,r.nombre_rol FROM usuario u JOIN rol r USING(id_rol)
                WHERE u.id_usuario=$1 AND u.estado='Activo' FOR SHARE OF u`, [receptor]);
            if (!usuario.rows.length)throw new ErrorHttp(400, 'El receptor debe ser un usuario activo');
            if (usuario.rows[0].nombre_rol !== config.roles.TECNICO)throw new ErrorHttp(400, 'Selecciona un técnico activo para la asignación');
            const recepcion = await client.query('INSERT INTO recepcion_material (id_usuario_receptor) VALUES ($1) RETURNING id_recepcion', [receptor]);
            idRecepcion = recepcion.rows[0].id_recepcion;
        }
        const saldo = calcular(articulo, solicitud, {original});
        await client.query('UPDATE articulo SET stock_actual=$2,precio_pmp=$3,stock_comprometido=$4 WHERE id_articulo=$1', [id, saldo.stock_actual, saldo.precio_pmp, saldo.stock_comprometido]);
        const obra = solicitud.tipo_movimiento === 'REVERSA' ? (original.id_obra || null): solicitud.id_obra;
        const movimiento = await client.query(`INSERT INTO movimiento_cardex
            (id_articulo,id_usuario,tipo_movimiento,cantidad,costo_unitario,justificacion,id_obra,id_recepcion,precio_lista_vigente,id_movimiento_origen,id_movimiento_revertido,id_detalle_inventario)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`, [id, responsable, solicitud.tipo_movimiento, saldo.cantidad_movimiento, saldo.costo_unitario, solicitud.justificacion, obra, idRecepcion, solicitud.tipo_movimiento === 'EGRESO' ? articulo.precio_lista: null, solicitud.id_movimiento_origen, solicitud.id_movimiento_revertido, conteoReferencia?.id_detalle_inventario ?? null]);
        const nuevos = {
            id_operacion: solicitud.id_operacion,
            id_articulo: id,
            id_usuario: responsable,
            solicitud,
            movimiento: movimiento.rows[0],
            saldo,
            ...(conteoReferencia ? {conteo_referencia: conteoReferencia}: {})
        };
        await registrarAuditoria(client, {
            id_usuario: responsable,
            tabla_afectada: 'movimiento_cardex',
            id_registro_afectado: movimiento.rows[0].id_movimiento,
            accion: 'REGISTRAR_MOVIMIENTO',
            valores_anteriores: {stock_actual: articulo.stock_actual, stock_comprometido: articulo.stock_comprometido, precio_pmp: articulo.precio_pmp},
            valores_nuevos: nuevos
        });
        await client.query('COMMIT');
        return {movimiento: movimiento.rows[0], saldo, repetida: false};
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '22003') throw new ErrorHttp(400, 'La operación supera el límite de cantidad o costo');
        if (error.code === '23503') throw new ErrorHttp(400, 'Una referencia de la operación ya no existe');
        throw error;
    } finally {
        client.release();
    }
}
module.exports = {registrar, calcular, validar, referencias, receptores, analizar, restante, referenciaConteo, validarCantidadAjuste, totalAjustadoConteoSql};
