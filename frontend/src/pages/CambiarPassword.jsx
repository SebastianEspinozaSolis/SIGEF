/*
 * Cambio de contraseña personal: solicita la contraseña actual, la nueva y su confirmación.
 * Envía la solicitud al backend y muestra su resultado; no permite cambiar contraseñas de otras personas.
 */

import { useState } from 'react';
import { api } from '../api/cliente';

// Página para cambiar la contraseña propia del usuario logueado
export default function CambiarPassword() {
    const [formulario, setFormulario] = useState({ passwordActual: '', passwordNueva: '', confirmacion: '' });
    const [mensaje, setMensaje] = useState('');
    const [guardando, setGuardando] = useState(false);

    // Envía la nueva contraseña al backend y muestra el mensaje de resultado
    async function enviar(evento) {
        evento.preventDefault();
        setMensaje('');
        if (formulario.passwordNueva !== formulario.confirmacion) {
            setMensaje('La confirmación no coincide');
            return;
        }
        if (new TextEncoder().encode(formulario.passwordNueva).length > 72) {
            setMensaje('La nueva contraseña supera los caracteres permitidos. Las tildes y emojis pueden ocupar más espacios.');
            return;
        }
        setGuardando(true);
        try {
            const datosRespuesta = await api('/api/auth/password', { method: 'PATCH', body: formulario });
            setFormulario({ passwordActual: '', passwordNueva: '', confirmacion: '' });
            setMensaje(datosRespuesta.mensaje);
        } catch (errorOperacion) {
            setMensaje(errorOperacion.message);
        } finally {
            setGuardando(false);
        }
    }

    return (
        <section>
            <h2>Cambiar mi contraseña</h2>
            <p>La nueva contraseña debe tener al menos 8 caracteres, una letra y un número.</p>
            <form onSubmit={enviar}>
                <label>Contraseña actual
                    <input type="password" autoComplete="current-password" required maxLength={72}
                        value={formulario.passwordActual} onChange={(evento) => setFormulario({ ...formulario, passwordActual: evento.target.value })} />
                </label>
                <label>Nueva contraseña
                    <input type="password" autoComplete="new-password" required minLength={8} maxLength={72}
                        value={formulario.passwordNueva} onChange={(evento) => setFormulario({ ...formulario, passwordNueva: evento.target.value })} />
                </label>
                <label>Confirmar nueva contraseña
                    <input type="password" autoComplete="new-password" required minLength={8} maxLength={72}
                        value={formulario.confirmacion} onChange={(evento) => setFormulario({ ...formulario, confirmacion: evento.target.value })} />
                </label>
                <button disabled={guardando}>{guardando ? 'Guardando...' : 'Cambiar contraseña'}</button>
            </form>
            <p role="status">{mensaje}</p>
        </section>
    );
}
