/*
 * Menú principal del ERP: reúne los accesos y las alertas disponibles para el usuario.
 * Las opciones dependen del perfil (ver menu.js); el acceso a terreno prepara la sesión del técnico antes de abrir Gamma.
 */

import { useState } from 'react';
import { prepararSesionTerreno } from '../utils/sesion';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../roles';
import { menuPorRol } from '../menu';
import AlertasInicio from '../components/AlertasInicio';
import './alpha/alpha.css';

function saludo(ahora) {
    const hora = Number(new Intl.DateTimeFormat('es-CL', { hour: 'numeric', hour12: false, timeZone: 'America/Santiago' }).format(ahora));
    if (hora < 12) return 'Buenos días';
    if (hora < 20) return 'Buenas tardes';
    return 'Buenas noches';
}

// Página de inicio que se muestra después de iniciar sesión
export default function Inicio() {
    const { usuario } = useAuth();
    const [errorTerreno, setErrorTerreno] = useState('');
    function abrirTerreno(evento) {
        try {
            if (prepararSesionTerreno(usuario)) return;
            setErrorTerreno('Tu sesión no permite acceder a terreno. Vuelve a iniciar sesión.');
        } catch {
            setErrorTerreno('No se pudo preparar la sesión de terreno en este navegador.');
        }
        evento.preventDefault();
    }

    const [ahora] = useState(() => new Date());
    const secciones = menuPorRol(usuario.rol);
    const fecha = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(ahora);

    // Cada rol ve únicamente las entradas que puede utilizar.
    return (
        <section className="alpha inicio">
            <header className="inicio-bienvenida">
                <div>
                    <p className="inicio-fecha">{fecha}</p>
                    <h1>{saludo(ahora)}, {usuario.nombres}</h1>
                    <p>¿Qué necesitas hacer hoy? Elige una opción para comenzar.</p>
                </div>
            </header>

            {errorTerreno && <p role="alert">{errorTerreno}</p>}

            {secciones.map((seccion) => (
                <section key={seccion.titulo} className="inicio-seccion" aria-labelledby={`menu-${seccion.titulo}`}>
                    <h2 id={`menu-${seccion.titulo}`}>{seccion.titulo}</h2>
                    <nav className="alpha-menu" aria-label={seccion.titulo}>
                        {seccion.opciones.map((o) => (
                            <Link key={o.to} to={o.to} onClick={o.terreno ? abrirTerreno : undefined}>
                                <span className="inicio-icono"><i className={`bi ${o.icono}`} aria-hidden="true" /></span>
                                <strong>{o.titulo}</strong>
                                <span>{o.descripcion}</span>
                            </Link>
                        ))}
                        {seccion.titulo === 'Finanzas' && usuario.rol === ROLES.ADMINISTRACION && (
                            <div className="alpha-menu-pendiente">
                                <span className="inicio-icono"><i className="bi bi-hourglass-split" aria-hidden="true" /></span>
                                <strong>Presupuestos</strong><span>Pendiente de implementación</span>
                            </div>
                        )}
                    </nav>
                </section>
            ))}

            <AlertasInicio rol={usuario.rol} />
        </section>
    );
}
