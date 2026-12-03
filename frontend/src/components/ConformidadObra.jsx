/*
 * Consulta y muestra en el ERP la firma de conformidad guardada para una obra.
 * Recupera los trazos comprimidos o la imagen anterior y los presenta sin permitir editar la firma.
 */

import useRegistro from '../hooks/useRegistro';
import FirmaGuardada from './FirmaGuardada';

export default function ConformidadObra({ id }) {
    const { datos, error, cargando, recargar } = useRegistro(`/api/obras/${id}/firma`);
    return <section aria-label="Conformidad del cliente">
        <h2>Conformidad del cliente</h2>
        {cargando ? <p role="status">Cargando conformidad…</p>
            : error ? <p role="alert">No se pudo cargar la firma. <button type="button" onClick={recargar}>Reintentar</button></p>
                : datos?.firma_conformidad ? <FirmaGuardada key={datos.firma_conformidad} texto={datos.firma_conformidad} />
                    : <p>Sin firma de conformidad registrada.</p>}
    </section>;
}
