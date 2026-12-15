/*
 * Consulta reutilizable para listados con búsqueda y páginas.
 * Al buscar vuelve a la primera página; cada pantalla decide cómo dibujar los registros recibidos.
 */

import { useState } from 'react';
import useRegistro from './useRegistro';

// Comparte la consulta paginada; cada pantalla conserva su selector o tabla.
export default function useListado(ruta) {
    const [busqueda, setBusqueda] = useState('');
    const [pagina, setPagina] = useState(1);
    // q es el nombre que espera la API; busqueda es el nombre interno del estado.
    const parametros = new URLSearchParams({ q: busqueda, pagina });
    const consulta = useRegistro(`${ruta}${ruta.includes('?') ? '&' : '?'}${parametros}`, 250);

    function buscar(valor) {
        setBusqueda(valor);
        setPagina(1);
    }

    // Conserva q para las pantallas y selectores que ya consumen este hook.
    return { ...consulta, q: busqueda, buscar, pagina, setPagina };
}
