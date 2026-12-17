/*
 * Comunicación con el backend: envía consultas, formularios y solicitudes de descarga.
 * Añade la sesión correspondiente y convierte los errores en mensajes utilizables por las pantallas. Reutilízalo para nuevas llamadas.
 */

//Centraliza la API global para el frontend y el uso del token
//Permite ademas manejar los errores de manera centralizada y uniforme
import { API_URL } from '../config';
import { configuracionSesion } from '../utils/sesion';


export async function api(ruta, { method = 'GET', body, archivo = false, sesion, signal } = {}) {
    const area = sesion || (ruta.startsWith('/api/gamma/') ? 'gamma' : configuracionSesion(window.location.pathname).area);
    const claveToken = area === 'gamma' ? 'gamma-token' : 'token';
    const token = localStorage.getItem(claveToken); //Comprueba si hay token

    let respuesta;
    let datos;
    try {
        // El token se agrega a la cabecera de la petición.
        respuesta = await fetch(`${API_URL}${ruta}`, {
            method,
            signal,
            headers: {
                'Content-Type': 'application/json',
                ...(token && { Authorization: `Bearer ${token}` }),
            },
            body: body ? JSON.stringify(body) : undefined, // Solo agrega body JSON si hay contenido
        });

        if (archivo && respuesta.ok) return await respuesta.blob();
        datos = await respuesta.json().catch(error => {
            // Una respuesta sin JSON usa el mensaje general; un corte de red sí debe notificarse.
            if (error instanceof SyntaxError) return {};
            throw error;
        });
    } catch (error) {
        // Conserva las cancelaciones para que los hooks no las muestren como errores.
        signal?.throwIfAborted();
        if (error.name === 'AbortError') throw error;
        if (error instanceof TypeError) {
            throw new Error('No se pudo completar la solicitud. Intenta nuevamente en unos momentos. Si el problema continúa, verifica tu conexión.', { cause: error });
        }
        throw error;
    }
    // Cancelar una lectura no debe tratarse como un fallo ni cerrar la sesión.
    signal?.throwIfAborted();

    // Manejo de errores centralizado
    if (!respuesta.ok) {
        // Una respuesta de la sesión anterior no debe cerrar una sesión iniciada mientras esperaba.
        if (respuesta.status === 401 && token && localStorage.getItem(claveToken) === token && ruta !== '/api/auth/login') {
            localStorage.removeItem(claveToken); // Elimina token invalido
            window.dispatchEvent(new CustomEvent('sesion-invalida', { detail: { sesion: area } })); // Lleva al login
        }
        const error = new Error(datos.mensaje || 'Error en la petición');
        error.status = respuesta.status;
        error.errores = datos.errores;
        throw error;
    }
    return datos;
}

// Las descargas conservan el token y el mismo tratamiento de errores de la API.
export async function descargar(ruta, nombre) {
    const contenido = await api(ruta, { archivo: true });
    const url = URL.createObjectURL(contenido);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    document.body.appendChild(enlace);
    try { enlace.click(); }
    finally { enlace.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
