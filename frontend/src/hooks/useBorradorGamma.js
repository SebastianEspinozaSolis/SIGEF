/*
 * Borrador de terreno: recupera y guarda el formulario en el dispositivo mientras se trabaja.
 * Conserva los cambios y comunica los fallos de guardado. Un borrador local todavía no significa que el servidor lo recibió.
 */

import { useEffect, useRef, useState } from 'react';
import { leerBorrador, guardarBorrador, borrarBorrador } from '../utils/gammaOffline';
const errorTexto = error => error?.message || 'No se pudo guardar el borrador.';

// Cada cambio se escribe en orden; cambiar de vista no elimina el borrador.
export default function useBorrador(usuarioId, clave, inicial) {
    // Conserva el valor inicial para recuperar un formulario vacío al limpiar el borrador.
    const inicialRef = useRef(inicial);
    const [datos, setDatos] = useState(inicial);
    const [listo, setListo] = useState(false);
    const [iniciado, setIniciado] = useState(false);
    const [error, setError] = useState('');
    // Encadena guardados para que un cambio anterior no termine sobrescribiendo uno posterior.
    const escrituras = useRef(Promise.resolve());
    useEffect(() => {
        let activo = true;
        leerBorrador(usuarioId, clave).then(valor => {
            if (activo) {
                setDatos(valor || inicialRef.current);
                setIniciado(Boolean(valor));
                setListo(true);
            }
        }).catch(errorLectura => {
            if (activo) setError(errorTexto(errorLectura));
        });
        return () => {
            activo = false;
        };
    }, [usuarioId, clave]);
    function cambiar(nuevos) {
        setDatos(nuevos);
        escrituras.current = escrituras.current
            .catch(() => {})
            .then(() => guardarBorrador(usuarioId, clave, nuevos));
        escrituras.current.then(() => {
            setError('');
            setIniciado(true);
        }, errorGuardado => setError(`No se guardó el borrador: ${errorTexto(errorGuardado)}`));
    }
    async function limpiar() {
        // Espera los guardados en curso antes de eliminar la copia local.
        await escrituras.current.catch(() => {});
        await borrarBorrador(usuarioId, clave);
        setDatos(inicialRef.current);
        setIniciado(false);
    }
    return { datos, cambiar, listo, iniciado, error, limpiar };
}

