/*
 * Estructura común del ERP: menú lateral, cabecera con la sesión y área de contenido.
 * En el espacio Outlet aparece la pantalla de la dirección actual. Cambiar esta estructura afecta a las páginas que la usan.
 * El menú lateral muestra solo las opciones del rol (ver menu.js); en pantallas pequeñas se abre con el botón "Menú".
 */

import { Suspense, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { menuPorRol } from '../menu';
import { prepararSesionTerreno } from '../utils/sesion';
import logo from '../assets/logo-fyag.png';

function iniciales(usuario) {
    return `${usuario.nombres?.[0] ?? ''}${usuario.apellidos?.[0] ?? ''}`.toUpperCase();
}

export default function Layout() {
    const { usuario, logout } = useAuth();
    const { pathname } = useLocation();
    const [menuAbierto, setMenuAbierto] = useState(false);
    const [rutaMenu, setRutaMenu] = useState(pathname);
    const [errorTerreno, setErrorTerreno] = useState('');
    const secciones = menuPorRol(usuario.rol);

    // Al navegar se cierra el menú en celulares.
    if (rutaMenu !== pathname) {
        setRutaMenu(pathname);
        setMenuAbierto(false);
    }

    // Prepara las credenciales de Gamma antes de seguir el enlace al portal de terreno.
    function abrirTerreno(evento) {
        try {
            if (prepararSesionTerreno(usuario)) return;
            setErrorTerreno('Tu sesión no permite acceder a terreno. Vuelve a iniciar sesión.');
        } catch {
            setErrorTerreno('No se pudo preparar la sesión de terreno en este navegador.');
        }
        evento.preventDefault();
    }

    return (
        <div className={`erp${menuAbierto ? ' erp-menu-abierto' : ''}`}>
            <aside className="erp-lateral" id="erp-menu" aria-label="Menú de navegación">
                <Link to="/" className="erp-marca" aria-label="Ir al inicio">
                    <img src={logo} alt="Frío y Agroindustria" />
                </Link>
                <nav className="erp-nav">
                    <NavLink to="/" end className="erp-nav-enlace">
                        <i className="bi bi-house-door" aria-hidden="true" /> Inicio
                    </NavLink>
                    {secciones.map((seccion) => (
                        <div key={seccion.titulo} className="erp-nav-grupo">
                            <p className="erp-nav-titulo">{seccion.titulo}</p>
                            {seccion.opciones.map((opcion) => (
                                <NavLink key={opcion.to} to={opcion.to} className="erp-nav-enlace" onClick={opcion.terreno ? abrirTerreno : undefined}>
                                    <i className={`bi ${opcion.icono}`} aria-hidden="true" /> {opcion.titulo}
                                </NavLink>
                            ))}
                        </div>
                    ))}
                </nav>
                <div className="erp-lateral-pie">
                    <NavLink to="/mi-cuenta/password" className="erp-nav-enlace">
                        <i className="bi bi-key" aria-hidden="true" /> Cambiar contraseña
                    </NavLink>
                    <button type="button" className="erp-nav-enlace erp-salir" onClick={logout}>
                        <i className="bi bi-box-arrow-right" aria-hidden="true" /> Cerrar sesión
                    </button>
                </div>
            </aside>
            <button type="button" className="erp-velo" aria-label="Cerrar menú" tabIndex={-1} onClick={() => setMenuAbierto(false)} />

            <div className="erp-cuerpo">
                <header className="erp-encabezado">
                    <button type="button" className="erp-boton-menu" aria-controls="erp-menu" aria-expanded={menuAbierto}
                        onClick={() => setMenuAbierto((abierto) => !abierto)}>
                        <i className={`bi ${menuAbierto ? 'bi-x-lg' : 'bi-list'}`} aria-hidden="true" /> Menú
                    </button>
                    <Link to="/" className="erp-marca-movil" aria-label="Ir al inicio"><img src={logo} alt="Frío y Agroindustria" /></Link>
                    <div className="erp-usuario">
                        <span className="erp-avatar" aria-hidden="true">{iniciales(usuario)}</span>
                        <span className="erp-usuario-datos">
                            <strong>{usuario.nombres} {usuario.apellidos}</strong>
                            <small>{usuario.rol}</small>
                        </span>
                        <button type="button" className="erp-salir-cabecera" onClick={logout} title="Cerrar sesión">
                            <i className="bi bi-box-arrow-right" aria-hidden="true" /><span> Salir</span>
                        </button>
                    </div>
                </header>
                <main className="erp-contenido">
                    {errorTerreno && <p role="alert">{errorTerreno}</p>}
                    {/* Conserva la cabecera mientras se descarga la pantalla solicitada. */}
                    <Suspense fallback={<p role="status" className="erp-cargando">Cargando pantalla…</p>}>
                        <Outlet />
                    </Suspense>
                </main>
            </div>
        </div>
    );
}
