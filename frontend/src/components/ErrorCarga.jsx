/*
 * Aviso reutilizable cuando una pantalla no logra obtener sus datos.
 * Ofrece volver o reintentar según el caso, para evitar que un registro inexistente deje la pantalla vacía.
 */

import { Link } from 'react-router-dom';

// Un registro inexistente permite volver; un fallo temporal también permite reintentar.
export default function ErrorCarga({ error, noEncontrado, volver, etiqueta = 'Volver al listado', estado, reintentar, mostrarVolver = true }) {
    const inexistente = error.status === 404;
    // Repetir la consulta no corrige un identificador inválido ni la falta de permisos.
    const temporal = !error.status || error.status >= 500 || [408, 429].includes(error.status);
    return <section>
        <p role="alert">{inexistente ? noEncontrado || 'Registro no encontrado.' : error.message}</p>
        {temporal && reintentar && <button type="button" onClick={reintentar}>Reintentar</button>}{' '}
        {mostrarVolver && volver && <Link className="boton" to={volver} state={estado}>{etiqueta}</Link>}
    </section>;
}
