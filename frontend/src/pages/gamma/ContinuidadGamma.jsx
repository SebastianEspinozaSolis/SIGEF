import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { consultarEspacio, solicitarPersistencia } from '../../utils/continuidadGamma';

const espacioVisible = bytes => `${(bytes / (1024 * 1024)).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MB`;

// Los avisos importantes permanecen visibles antes del contenido de cada pantalla.
export default function ContinuidadGamma({ limite }) {
    if (!limite.aviso) return null;
    return <section className={`gamma-panel gamma-continuidad ${limite.bloqueado ? 'gamma-continuidad-limite' : ''}`} role="status" aria-atomic="true">
        <h2>{limite.bloqueado ? 'Sincroniza antes de crear nuevos registros' : 'Tienes trabajo pendiente de sincronizar'}</h2>
        <p>{limite.pendientes} operaciones pendientes{limite.dias > 0 ? ` · La más antigua tiene ${limite.dias} días` : ''}.</p>
        <p className="gamma-ayuda">{limite.bloqueado
            ? 'Se alcanzaron 100 operaciones o siete días sin confirmar un envío. Puedes consultar tus datos y conservar los borradores ya iniciados. Usa papel para nuevos registros hasta sincronizar.'
            : 'Al llegar a 100 operaciones o siete días se pausarán los nuevos registros. Sincroniza cuando tengas conexión.'}</p>
        <Link className="gamma-volver" to="/terreno/pendientes">Ir a pendientes</Link>
    </section>;
}

// La información secundaria se consulta al final, sin desplazar las tareas.
export function AlmacenamientoGamma({ hayPendientes }) {
    const [espacio, setEspacio] = useState(null);
    const [mensaje, setMensaje] = useState('');
    const [ocupado, setOcupado] = useState(false);
    useEffect(() => {
        let activo = true;
        const actualizar = () => {
            consultarEspacio().then(espacioActual => {
                if (activo) setEspacio(espacioActual);
            });
        };
        actualizar();
        window.addEventListener('focus', actualizar);
        window.addEventListener('gamma-datos-locales', actualizar);
        return () => {
            activo = false;
            window.removeEventListener('focus', actualizar);
            window.removeEventListener('gamma-datos-locales', actualizar);
        };
    }, []);
    async function proteger() {
        setOcupado(true);
        setMensaje('');
        try {
            const concedido = await solicitarPersistencia();
            setMensaje(concedido ? 'Almacenamiento protegido por el navegador. Conserva tus datos hasta sincronizarlos.'
                : 'El navegador no concedió la protección. Puedes seguir trabajando; sincroniza con frecuencia y evita borrar los datos del sitio.');
            setEspacio(await consultarEspacio());
        } catch {
            setMensaje('No se pudo solicitar la protección. Tus registros guardados se conservan; vuelve a intentarlo.');
        }
        finally {
            setOcupado(false);
        }
    }
    return <details className="gamma-almacenamiento">
        <summary>Almacenamiento</summary>
        <div className="gamma-almacenamiento-contenido">
            <p><strong>Espacio utilizado:</strong> {espacio?.disponible ? espacioVisible(espacio.usado) : 'No disponible en este navegador'}</p>
            <p className="gamma-ayuda">Tus obras y registros se guardan en este navegador para trabajar sin conexión.</p>
            {espacio?.persistente === true && <p className="gamma-ayuda">Protección del almacenamiento activada. Recuerda sincronizar tus registros.</p>}
            {hayPendientes && <p className="gamma-ayuda">No borres los datos del navegador mientras tengas trabajo pendiente de envío.</p>}
            {espacio?.puedeSolicitar && espacio.persistente !== true && <>
                <p className="gamma-ayuda">Puedes solicitar al navegador que conserve estos datos frente a su limpieza automática.</p>
                <button type="button" disabled={ocupado} onClick={proteger}>{ocupado ? 'Solicitando…' : 'Proteger datos sin conexión'}</button>
            </>}
            {espacio && !espacio.puedeSolicitar && espacio.persistente !== true && <p className="gamma-ayuda">Este navegador no permite solicitar protección del almacenamiento.</p>}
            {mensaje && <p role="status">{mensaje}</p>}
        </div>
    </details>;
}
