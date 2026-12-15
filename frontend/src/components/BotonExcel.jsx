/* Descarga filtrada compartida por los listados; no necesita cargar todas las filas en pantalla. */
import { useState } from 'react';
import { descargar } from '../api/cliente';

export default function BotonExcel({ ruta, nombre, disabled = false }) {
    const [ocupado, setOcupado] = useState(false), [error, setError] = useState('');

    // Bloquea el botón durante la descarga y permite intentarlo de nuevo si falla.
    async function exportar() {
        setOcupado(true);
        setError('');
        try {
            await descargar(ruta, nombre);
        } catch (errorDescarga) {
            setError(errorDescarga.message);
        } finally {
            setOcupado(false);
        }
    }

    return <><button type="button" title="Descarga todos los registros de los filtros, hasta 10.000 filas" disabled={disabled || ocupado} onClick={exportar}>{ocupado ? 'Generando Excel...' : 'Exportar Excel'}</button>{error && <p role="alert">No se pudo descargar: {error}</p>}</>;
}
