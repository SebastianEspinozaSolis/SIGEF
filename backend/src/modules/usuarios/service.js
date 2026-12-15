// Gestión de cuentas, estados y anonimización con trazabilidad.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

// Logica de usuarios: validaciones, hashing y consultas a PostgreSQL
const bcrypt = require('bcryptjs');
const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const { registrarAuditoria } = require('../auditoria/service');
const { limpiarTexto, normalizarRut, errorRut, validarEmail, validarNombre, validarPassword } = require('../../utils/validaciones');
const { idPositivo, filtrosListado } = require('../../utils/catalogos');
const { roles } = require('../../config');
const { analizar, restante } = require('../movimientos/service');
const { randomBytes } = require('node:crypto');

// Lista usuarios sin devolver hashes de contraseñas
async function listarUsuarios(filtros = {}) {
    const {pagina, limite, offset, patron} = filtrosListado(filtros);
    const estado = filtros.estado || null, rol = filtros.rol || null;
    if (estado && !['Activo', 'Inactivo', 'Anonimizado'].includes(estado)) throw new ErrorHttp(400, 'Estado de usuario inválido');
    if (rol && !Object.values(roles).includes(rol)) throw new ErrorHttp(400, 'Rol inválido');
    // Busca el RUT con o sin puntos, guion y espacios, sin ampliar comodines del usuario.
    const rut = (filtros.q || '').replace(/[.\s-]/g, '');
    const valores = [patron, rut ? filtrosListado({q: rut}).patron: null, estado, rol];
    const desde =`FROM usuario u JOIN rol r ON r.id_rol=u.id_rol WHERE
        (concat_ws(' ',u.nombres,u.apellidos) ILIKE $1 OR
            (u.estado<>'Anonimizado' AND (u.email ILIKE $1 OR
                ($2::text IS NOT NULL AND regexp_replace(u.rut,'[.[:space:]-]','','g') ILIKE $2))))
        AND ($3::text IS NULL OR u.estado=$3) AND ($4::text IS NULL OR r.nombre_rol=$4)`;
    const total = await pool.query(`SELECT COUNT(*) AS total ${desde}`, valores);
    const resultadoConsulta = await pool.query(`SELECT u.id_usuario,
        CASE WHEN u.estado='Anonimizado' THEN NULL ELSE u.rut END AS rut,
        u.nombres,u.apellidos,
        CASE WHEN u.estado='Anonimizado' THEN NULL ELSE u.email END AS email,
        u.estado,r.nombre_rol AS rol ${desde}
        ORDER BY u.id_usuario LIMIT $5 OFFSET $6`, [...valores, limite, offset]);
    return {registros: resultadoConsulta.rows, total: Number(total.rows[0].total), pagina, limite};
}

// Normaliza y valida los datos antes de crear el usuario
async function crearUsuario(datos, idResponsable) {
    const rut = normalizarRut(datos.rut);
    const nombres = limpiarTexto(datos.nombres);
    const apellidos = limpiarTexto(datos.apellidos);
    const email = limpiarTexto(datos.email).toLowerCase();
    const password = datos.password;
    const id_rol = Number(datos.id_rol);

    // Se juntan todos los errores para mostrarlos de una vez, campo por campo
    const errores = {};
    const mensajeRut = errorRut(rut);
    if (mensajeRut) errores.rut = mensajeRut;
    if (!validarNombre(nombres)) errores.nombres = 'Mínimo 2 letras, sin números ni símbolos';
    if (!validarNombre(apellidos)) errores.apellidos = 'Mínimo 2 letras, sin números ni símbolos';
    if (!validarEmail(email)) errores.email = 'Correo inválido (ej: nombre@empresa.cl)';
    if (!validarPassword(password)) errores.password = 'Mínimo 8 caracteres, con al menos una letra y un número';
    if (!Number.isInteger(id_rol) || id_rol <= 0) errores.id_rol = 'Selecciona un rol';

    if (Object.keys(errores).length > 0) {
        throw new ErrorHttp(400, 'Hay datos inválidos', errores);
    }

    const hash = await bcrypt.hash(password, 10);

    // Una misma conexion guarda el usuario y su auditoria: se confirman ambos o ninguno
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const resultadoConsulta = await client.query(
            `INSERT INTO usuario (rut, nombres, apellidos, email, password_hash, id_rol)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id_usuario, rut, nombres, apellidos, email, id_rol, estado`,
            [rut, nombres, apellidos, email, hash, id_rol]
        );
        const usuario = resultadoConsulta.rows[0];
        // Registrar auditoria de la creación del usuario
        await registrarAuditoria(client, {
            id_usuario: idResponsable,
            tabla_afectada: 'usuario',
            id_registro_afectado: usuario.id_usuario,
            accion: 'CREAR_USUARIO',
            valores_nuevos: usuario,
        });
        await client.query('COMMIT');
        return usuario;
    } catch (error) {
        // Indica que hubo un error y deshace la transacción, para no dejar el usuario creado sin auditoria
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            throw new ErrorHttp(409, 'El RUT o el correo ya están registrados');
        }
        if (error.code === '23503') {
            throw new ErrorHttp(400, 'El rol indicado no existe');
        }
        throw error;
    } finally {
        client.release();
    }
}

// Valida el estado e impide desactivar la cuenta del propio responsable
async function cambiarEstado(idUsuario, estado, idResponsable) {
    const id = Number(idUsuario);
    if (!Number.isSafeInteger(id) || id <= 0 || !['Activo', 'Inactivo'].includes(estado)) {
        throw new ErrorHttp(400, 'Usuario o estado inválido');
    }
    // Evita que el administrador pierda su propio acceso por accidente.
    if (id === idResponsable && estado === 'Inactivo') {
        throw new ErrorHttp(400, 'No puedes desactivar tu propia cuenta');
    }
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Bloquea la fila hasta terminar para registrar el estado anterior real
        const anterior = await client.query('SELECT estado FROM usuario WHERE id_usuario = $1 FOR UPDATE', [id]);
        if (!anterior.rows[0]) throw new ErrorHttp(404, 'Usuario no encontrado');
        if (anterior.rows[0].estado === 'Anonimizado') throw new ErrorHttp(409, 'Una cuenta anonimizada no puede reactivarse ni modificarse');
        // Repetir el mismo estado no genera un evento de cambio
        if (anterior.rows[0].estado === estado) {
            await client.query('COMMIT');
            return { id_usuario: id, estado };
        }
        const resultadoConsulta = await client.query(
            'UPDATE usuario SET estado = $1 WHERE id_usuario = $2 RETURNING id_usuario, estado',
            [estado, id]
        );
        await registrarAuditoria(client, {
            id_usuario: idResponsable,
            tabla_afectada: 'usuario',
            id_registro_afectado: id,
            accion: 'CAMBIAR_ESTADO',
            valores_anteriores: { estado: anterior.rows[0].estado },
            valores_nuevos: { estado },
        });
        await client.query('COMMIT');
        return resultadoConsulta.rows[0];
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// La baja definitiva conserva las relaciones historicas y retira la identificacion de la ficha.
async function anonimizarUsuario(idUsuario, confirmacion, idResponsable) {
    const id = idPositivo(idUsuario), responsable = idPositivo(idResponsable);
    if (id === responsable) throw new ErrorHttp(400, 'No puedes anonimizar tu propia cuenta');
    if (confirmacion !== 'ANONIMIZAR') throw new ErrorHttp(400, 'Escribe ANONIMIZAR para confirmar la baja definitiva');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Serializa la baja con reactivaciones y nuevas asignaciones al usuario.
        const anterior = (await client.query('SELECT id_usuario, estado, rut, nombres, apellidos, email FROM usuario WHERE id_usuario=$1 FOR UPDATE', [id])).rows[0];
        if (!anterior) throw new ErrorHttp(404, 'Usuario no encontrado');
        if (anterior.estado === 'Anonimizado') {
            await client.query('COMMIT');
            return anterior;
        }
        if (anterior.estado !== 'Inactivo') throw new ErrorHttp(409, 'Desactiva la cuenta antes de anonimizarla');
        const obras = (await client.query(`SELECT EXISTS(SELECT 1 FROM obra WHERE id_tecnico=$1
            AND estado IN ('En proceso','Suspendida')) AS pendientes`, [id])).rows[0];
        if (obras.pendientes) throw new ErrorHttp(409, 'Reasigna o resuelve sus obras en proceso o suspendidas antes de anonimizar');
        // Incluye egresos y reversas para comprobar el saldo real de cada asignacion.
        const movimientos = (await client.query(`SELECT m.*,r.id_usuario_receptor FROM movimiento_cardex m
            LEFT JOIN recepcion_material r ON r.id_recepcion=m.id_recepcion
            WHERE m.id_articulo IN (SELECT a.id_articulo FROM movimiento_cardex a
                JOIN recepcion_material ar ON ar.id_recepcion=a.id_recepcion
                WHERE a.tipo_movimiento='USO_INTERNO' AND ar.id_usuario_receptor=$1)`, [id])).rows;
        const resumen = analizar(movimientos);
        if (movimientos.some(movimiento => movimiento.tipo_movimiento === 'USO_INTERNO' && movimiento.id_usuario_receptor === id && restante(movimiento, resumen) > 0n)) {
            throw new ErrorHttp(409, 'Tiene materiales asignados pendientes. Registra su consumo o devolución antes de anonimizar');
        }
        const hash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
        const usuario = (await client.query(`UPDATE usuario SET rut=$2,nombres='Usuario',apellidos=$3,email=$4,
            password_hash=$5,estado='Anonimizado' WHERE id_usuario=$1
            RETURNING id_usuario,rut,nombres,apellidos,email,estado`,
        [id,`AN${id}`,`anonimizado #${id}`,`usuario-${id}-${randomBytes(12).toString('hex')}@anon.invalid`, hash])).rows[0];
        // Retira snapshots personales de esta ficha, incluso versiones antiguas o anidadas.
        // Conserva identificadores, estado, rol, accion, fecha y responsable de cada evento.
        await client.query(`UPDATE registro_auditoria SET
            valores_anteriores=CASE WHEN valores_anteriores IS NULL THEN NULL ELSE jsonb_strip_nulls(jsonb_build_object(
                'id_usuario',$1::int,'estado',valores_anteriores->'estado','id_rol',valores_anteriores->'id_rol','datos_personales_retirados',true)) END,
            valores_nuevos=CASE WHEN valores_nuevos IS NULL THEN NULL ELSE jsonb_strip_nulls(jsonb_build_object(
                'id_usuario',$1::int,'estado',valores_nuevos->'estado','id_rol',valores_nuevos->'id_rol','datos_personales_retirados',true)) END
            WHERE tabla_afectada='usuario' AND id_registro_afectado=$1`, [id]);
        await registrarAuditoria(client, {
            id_usuario: responsable,
            tabla_afectada: 'usuario',
            id_registro_afectado: id,
            accion: 'ANONIMIZAR_USUARIO',
            valores_anteriores: {estado: 'Inactivo'},
            valores_nuevos: {id_usuario: id, estado: 'Anonimizado'}
        });
        await client.query('COMMIT');
        return usuario;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { listarUsuarios, crearUsuario, cambiarEstado, anonimizarUsuario };
