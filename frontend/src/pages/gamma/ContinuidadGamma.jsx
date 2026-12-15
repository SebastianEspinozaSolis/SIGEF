import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { consultarEspacio, solicitarPersistencia } from '../../utils/continuidadGamma';

const espacioVisible = bytes => `${(bytes / (1024 * 1024)).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MB`;

export default function ContinuidadGamma({ limite, mostrarEspacio }) {
    const [espacio, setEspacio] = useState(null);
    const [mensaje, setMensaje] = useState('');
    const [ocupado, setOcupado] = useState(false);
    useEffect(() => {
        let activo = true;
        const actualizar = () => {
            consultarEspacio().then(valor => {
            if (activo) setEspacio(valor);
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
    return <>
        {limite.aviso && <section className={`gamma-panel gamma-continuidad ${limite.bloqueado ? 'gamma-continuidad-limite' : ''}`} role="status" aria-atomic="true">
            <h2>{limite.bloqueado ? 'Sincroniza antes de crear nuevos registros' : 'Tienes trabajo pendiente de sincronizar'}</h2>
            <p>{limite.pendientes} operaciones pendientes{limite.dias > 0 ? ` · La más antigua tiene ${limite.dias} días` : ''}.</p>
            <p className="gamma-ayuda">{limite.bloqueado
                ? 'Se alcanzaron 100 operaciones o siete días sin confirmar un envío. Puedes consultar tus datos y conservar los borradores ya iniciados. Usa papel para nuevos registros hasta sincronizar.'
                : 'Al llegar a 100 operaciones o siete días se pausarán los nuevos registros. Sincroniza cuando tengas conexión.'}</p>
            <Link className="gamma-volver" to="/terreno/pendientes">Ir a pendientes</Link>
        </section>}
        {mostrarEspacio && <section className="gamma-panel gamma-almacenamiento" aria-label="Almacenamiento del dispositivo">
            <h2>Datos guardados en este dispositivo</h2>
            <p>{espacio?.disponible ? `Este sitio utiliza ${espacioVisible(espacio.usado)}. Cuota estimada del navegador: ${espacioVisible(espacio.capacidad)}.` : 'El navegador no informa el uso y la cuota de almacenamiento de este sitio.'}</p>
            <p className="gamma-ayuda">Esta cuota no representa el espacio libre total del dispositivo.</p>
            <p className="gamma-ayuda">{espacio?.persistente === true ? 'Protección del almacenamiento activada. Esto no reemplaza la sincronización.'
                : 'Evita borrar los datos del navegador mientras tengas trabajo sin enviar.'}</p>
            {espacio?.puedeSolicitar && espacio.persistente !== true && <button type="button" disabled={ocupado} onClick={proteger}>{ocupado ? 'Solicitando…' : 'Proteger datos sin conexión'}</button>}
            {espacio && !espacio.puedeSolicitar && espacio.persistente !== true && <p className="gamma-ayuda">Este navegador no permite solicitar protección del almacenamiento.</p>}
            {mensaje && <p role="status">{mensaje}</p>}
        </section>}
    </>;
}
