// Consulta de materiales entregados a técnicos y sus firmas de recepción.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const pool = require('../../db');
const ErrorHttp = require('../../utils/ErrorHttp');
const { idPositivo, filtrosListado } = require('../../utils/catalogos');

// Una recepción agrupa los movimientos entregados al técnico, sin confundirlos con consumos posteriores.
const desde = `FROM recepcion_material r JOIN usuario u ON u.id_usuario=r.id_usuario_receptor`;
const columnas = `r.id_recepcion,u.nombres || ' ' || u.apellidos AS tecnico,r.fecha_firma,
    (r.firma IS NOT NULL) AS firmada,
    (SELECT MIN(m.fecha_hora) FROM movimiento_cardex m WHERE m.id_recepcion=r.id_recepcion) AS fecha_entrega`;
// Lista entregas por técnico y estado de firma, incluyendo búsqueda y paginación.
async function listar(filtros = {}) {
    const { pagina, limite, patron, offset } = filtrosListado(filtros);
    const estado = filtros.estado || null;
    if (estado && !['pendiente', 'confirmada'].includes(estado)) throw new ErrorHttp(400, 'Estado de recepción inválido');
    const filtroSql = `WHERE ($2::text IS NULL OR (r.firma IS NOT NULL)=($2='confirmada'))
        AND (u.nombres || ' ' || u.apellidos ILIKE $1 OR r.id_recepcion::text ILIKE $1 OR EXISTS (
            SELECT 1 FROM movimiento_cardex m JOIN articulo a USING(id_articulo)
            LEFT JOIN obra o USING(id_obra) WHERE m.id_recepcion=r.id_recepcion
            AND (a.nombre ILIKE $1 OR a.codigo_interno ILIKE $1 OR o.nombre_obra ILIKE $1)))`;
    const total = await pool.query(`SELECT COUNT(*) AS total ${desde} ${filtroSql}`, [patron, estado]);
    const resultadoConsulta = await pool.query(`SELECT ${columnas} ${desde} ${filtroSql}
        ORDER BY r.id_recepcion DESC LIMIT $3 OFFSET $4`, [patron, estado, limite, offset]);
    return { registros: resultadoConsulta.rows, total: Number(total.rows[0].total), pagina, limite };
}
// Reúne los materiales y cantidades de una recepción, sin descontarlos otra vez.
async function obtener(idEntrada) {
    const id = idPositivo(idEntrada);
    const resultadoConsulta = await pool.query(`SELECT ${columnas}, COALESCE((SELECT json_agg(fila ORDER BY fila.id_movimiento) FROM (
        SELECT m.id_movimiento,m.tipo_movimiento,m.cantidad,m.fecha_hora,a.codigo_interno,a.nombre,a.unidad_medida,
            o.nombre_obra FROM movimiento_cardex m JOIN articulo a USING(id_articulo)
            LEFT JOIN obra o USING(id_obra) WHERE m.id_recepcion=r.id_recepcion
        ) fila),'[]'::json) AS materiales ${desde} WHERE r.id_recepcion=$1`, [id]);
    if (!resultadoConsulta.rows[0]) throw new ErrorHttp(404, 'Entrega no encontrada');
    return resultadoConsulta.rows[0];
}
// Consulta la firma y su fecha para la entrega solicitada.
async function obtenerFirma(idEntrada) {
    const resultadoConsulta = await pool.query('SELECT firma,fecha_firma FROM recepcion_material WHERE id_recepcion=$1', [idPositivo(idEntrada)]);
    if (!resultadoConsulta.rows[0]) throw new ErrorHttp(404, 'Entrega no encontrada');
    return resultadoConsulta.rows[0];
}
module.exports = { listar, obtener, obtenerFirma };
