/*
 * Consulta reutilizable para cargar datos de una dirección del backend.
 * Entrega datos, estado de carga, error y reintento; evita mostrar respuestas antiguas si cambia la consulta.
 */

import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/cliente';

// Una ruta nula desactiva la consulta, por ejemplo al abrir un formulario nuevo.
export default function useRegistro(ruta, espera = 0) {
    const [resultado, setResultado] = useState(null);
    // Este contador fuerza una nueva consulta; no es la versión de un registro del servidor.
    const [version, setVersion] = useState(0);
    const recargar = useCallback(() => setVersion((versionActual) => versionActual + 1), []);

    useEffect(() => {
        if (!ruta) return;
        let vigente = true;
        const controlador = new AbortController();
        const cargar = () => api(ruta, { signal: controlador.signal })
            .then((datos) => {
                if (vigente) setResultado({ ruta, version, datos });
            })
            .catch((error) => {
                if (vigente) setResultado({ ruta, version, error });
            });
        // La espera evita consultar por cada pulsación al escribir una búsqueda.
        const temporizador = espera > 0 ? setTimeout(cargar, espera) : null;
        if (espera === 0) cargar();
        // Al cambiar la consulta o salir, deja de esperar la respuesta anterior.
        return () => {
            vigente = false;
            clearTimeout(temporizador);
            controlador.abort();
        };
    }, [ruta, version, espera]);

    const vigente = Boolean(ruta) && resultado?.ruta === ruta && resultado?.version === version;
    return {
        datos: vigente ? resultado.datos ?? null : null,
        error: vigente ? resultado.error ?? null : null,
        cargando: Boolean(ruta) && !vigente,
        recargar,
    };
}
