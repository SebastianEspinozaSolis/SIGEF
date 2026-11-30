// Ofrece la instalación únicamente cuando el navegador entrega una invitación válida.
import { useState, useSyncExternalStore } from 'react';
import { obtenerInstalacionGamma, escucharInstalacionGamma, descartarInstalacionGamma } from '../../utils/gammaPwa';

export default function InstalarGamma() {
    const solicitud = useSyncExternalStore(escucharInstalacionGamma, obtenerInstalacionGamma);
    const [instalando, setInstalando] = useState(false);
    const [error, setError] = useState('');
    async function instalar() {
        setInstalando(true);
        setError('');
        try {
            await solicitud.prompt();
            await solicitud.userChoice;
        } catch {
            setError('No se pudo abrir la instalación. Prueba desde el menú de tu navegador.');
        } finally {
            descartarInstalacionGamma();
            setInstalando(false);
        }
    }
    if (!solicitud && !error) return null;
    return <section className="gamma-panel" aria-label="Instalar aplicación">
        {solicitud && <><p>Accede a terreno desde el inicio de tu teléfono.</p>
            <button className="gamma-principal" disabled={instalando} onClick={instalar}>
                {instalando ? 'Abriendo instalación…' : 'Instalar SIGEF Terreno'}
            </button></>}
        {error && <p role="alert">{error}</p>}
    </section>;
}
