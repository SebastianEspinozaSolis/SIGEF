// Para cada detalle (alias d), comprueba si faltan hojas completadas de sus unidades.
// Fragmento interno fijo: no recibe datos de formularios ni ejecuta consultas.
const unidadesPendientesSql = `(SELECT COUNT(*) FROM hoja_de_servicio h
    WHERE h.id_detalle_presupuesto=d.id_detalle_presupuesto
    AND h.numero_unidad BETWEEN 1 AND d.cantidad AND h.estado='Completada')<d.cantidad`;

module.exports = { unidadesPendientesSql };
