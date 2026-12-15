// Consulta del catálogo de perfiles de acceso.
// El servicio recibe datos y devuelve resultados; las rutas manejan las peticiones HTTP.

const pool = require('../../db');

// Consulta los roles disponibles en la base de datos
async function listarRoles() {
    const resultadoConsulta = await pool.query('SELECT id_rol, nombre_rol FROM rol ORDER BY id_rol');
    return resultadoConsulta.rows;
}

module.exports = { listarRoles };
