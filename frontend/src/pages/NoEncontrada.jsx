/*
 * Pantalla para una dirección que no corresponde a ninguna ruta del sistema.
 * Permite recuperar la navegación; los errores al cargar un registro se muestran dentro de su propia pantalla.
 */

import { Link } from 'react-router-dom';

export default function NoEncontrada() {
    return <section className="no-encontrada">
        <i className="bi bi-signpost-split" aria-hidden="true" />
        <h1>Página no encontrada</h1>
        <p>La dirección que abriste no corresponde a una página del sistema.</p>
        <Link to="/" className="boton-principal"><i className="bi bi-house-door" aria-hidden="true" /> Volver al inicio</Link>
    </section>;
}
