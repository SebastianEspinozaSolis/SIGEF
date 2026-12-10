/*
 * Pantalla de inicio del ERP: saludo, acciones rápidas del rol y alertas que requieren atención.
 * La navegación completa está en el menú lateral (Layout); aquí solo van los atajos más usados (ver menu.js).
 * El técnico ve un acceso grande al portal de terreno, que prepara su sesión antes de abrir Gamma.
 */

import { useState } from 'react';
import { prepararSesionTerreno } from '../utils/sesion';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../roles';
import { ACCIONES_RAPIDAS } from '../menu';
import AlertasInicio from '../components/AlertasInicio';
import './alpha/alpha.css';

function saludo(ahora) {
    const hora = Number(new Intl.DateTimeFormat('es-CL', { hour: 'numeric', hour12: false, timeZone: 'America/Santiago' }).format(ahora));
    if (hora < 12) return 'Buenos días';
    if (hora < 20) return 'Buenas tardes';
    return 'Buenas noches';
}

export default function Inicio() {
    const { usuario } = useAuth();
    const [errorTerreno, setErrorTerreno] = useState('');
    const [ahora] = useState(() => new Date());
    function abrirTerreno(evento) {
        try {
            if (prepararSesionTerreno(usuario)) return;
            setErrorTerreno('Tu sesión no permite acceder a terreno. Vuelve a iniciar sesión.');
        } catch {
            setErrorTerreno('No se pudo preparar la sesión de terreno en este navegador.');
        }
        evento.preventDefault();
    }

    const acciones = ACCIONES_RAPIDAS[usuario.rol] ?? [];
    const fecha = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(ahora);

    return (
        <section className="alpha inicio">
            <header className="inicio-bienvenida">
                <div>
                    <p className="inicio-fecha">{fecha}</p>
                    <h1>{saludo(ahora)}, {usuario.nombres}</h1>
                </div>
                {acciones.length > 0 && (
                    <nav className="inicio-acciones" aria-label="Acciones rápidas">
                        {acciones.map((a) => (
                            <Link key={a.to} to={a.to}>
                                <i className={`bi ${a.icono}`} aria-hidden="true" /> {a.titulo}
                            </Link>
                        ))}
                    </nav>
                )}
            </header>

            {errorTerreno && <p role="alert">{errorTerreno}</p>}

            {usuario.rol === ROLES.TECNICO && (
                <Link to="/terreno/" onClick={abrirTerreno} className="inicio-terreno">
                    <i className="bi bi-phone" aria-hidden="true" />
                    <span>
                        <strong>Ir al portal de terreno</strong>
                        <span>Revisa tus obras, completa las hojas de tarea y registra las firmas.</span>
                    </span>
                    <i className="bi bi-arrow-right" aria-hidden="true" />
                </Link>
            )}

            <AlertasInicio rol={usuario.rol} />
        </section>
    );
}
