/*
 * Rutas del sistema: relaciona cada dirección con su pantalla de Alpha, Beta, Gamma o administración.
 * Carga las pantallas cuando se visitan y aplica el acceso por sesión y perfil. Conserva las direcciones al rediseñar.
 */

import { lazy, Suspense } from 'react'; // Lazy loading de componentes para optimizar la carga inicial de la aplicación
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'; // Rutas y rutas hijas
import Login from './pages/Login'; // Página de login
import Inicio from './pages/Inicio'; // Página de inicio
import RutaProtegida from './components/RutaProtegida'; // Componente que protege rutas según sesión y roles
import Layout from './components/Layout'; // Componente de layout que envuelve las páginas protegidas
import { ROLES } from './roles'; // Constantes de roles de usuario
import NoEncontrada from './pages/NoEncontrada';
import { rutaActual } from './utils/rutas.js';

// Conserva filtros, anclas y estado de navegación al abrir una dirección antigua del sistema.
function RedireccionAnterior() {
    const ubicacion = useLocation();
    const destino = rutaActual(ubicacion.pathname);
    return destino === ubicacion.pathname ? <NoEncontrada /> : <Navigate replace to={`${destino}${ubicacion.search}${ubicacion.hash}`} state={ubicacion.state} />;
}


// Se descargan al visitar una ruta permitida, sin cargar todos los módulos al iniciar.
const EntregasTecnicos = lazy(() => import('./pages/alpha/EntregasTecnicos'));
const RecepcionesCompra = lazy(() => import('./pages/alpha/RecepcionesCompra'));
const FacturasPorPagar = lazy(() => import('./pages/alpha/FacturasPorPagar'));
const DocumentosProveedor = lazy(() => import('./pages/alpha/DocumentosProveedor'));
const PagosDocumento = lazy(() => import('./pages/alpha/PagosDocumento'));
const EditorDocumentoProveedor = lazy(() => import('./pages/alpha/EditorDocumentoProveedor'));
const ComprobanteDocumentoProveedor = lazy(() => import('./pages/alpha/ComprobanteDocumentoProveedor'));
const CrearUsuario = lazy(() => import('./pages/admin/CrearUsuario'));
const Usuarios = lazy(() => import('./pages/admin/Usuarios'));
const Auditoria = lazy(() => import('./pages/admin/Auditoria'));
const CambiarPassword = lazy(() => import('./pages/CambiarPassword'));
const Fichas = lazy(() => import('./pages/alpha/Fichas'));
const ListadoFichas = lazy(() => import('./pages/alpha/ListadoFichas'));
const EditorFicha = lazy(() => import('./pages/alpha/EditorFicha'));
const Articulos = lazy(() => import('./pages/alpha/Articulos'));
const InformeBodega = lazy(() => import('./pages/alpha/InformeBodega'));
const EditorArticulo = lazy(() => import('./pages/alpha/EditorArticulo'));
const InventarioFisico = lazy(() => import('./pages/alpha/InventarioFisico'));
const ConteoInventario = lazy(() => import('./pages/alpha/ConteoInventario'));
const Cardex = lazy(() => import('./pages/alpha/Cardex'));
const Presupuestos = lazy(() => import('./pages/beta/Presupuestos'));
const EditorPresupuesto = lazy(() => import('./pages/beta/EditorPresupuesto'));
const TareasServicio = lazy(() => import('./pages/beta/TareasServicio'));
const EditorTareaServicio = lazy(() => import('./pages/beta/EditorTareaServicio'));
const Tecnicos = lazy(() => import('./pages/beta/Tecnicos'));
const Obras = lazy(() => import('./pages/beta/Obras'));
const EditorObra = lazy(() => import('./pages/beta/EditorObra'));
const DetalleObra = lazy(() => import('./pages/beta/DetalleObra'));
const CategoriasServicio = lazy(() => import('./pages/beta/CategoriasServicio'));
const Resumen = lazy(() => import('./pages/beta/Resumen'));
const FacturasCliente = lazy(() => import('./pages/beta/FacturasCliente'));
const EditorFacturaCliente = lazy(() => import('./pages/beta/EditorFacturaCliente'));
const DetalleFacturaCliente = lazy(() => import('./pages/beta/DetalleFacturaCliente'));
const PortalGamma = lazy(() => import('./pages/gamma/PortalGamma'));

// Componente principal de la aplicación que define las rutas y la estructura de navegación
export default function App() {
  return (
    <Routes>
      <Route path="/alpha/*" element={<RedireccionAnterior />} />
      <Route path="/beta/*" element={<RedireccionAnterior />} />
      <Route path="/gamma/*" element={<RedireccionAnterior />} />
      <Route path="/login" element={<Login />} />
      <Route path="/terreno/login" element={<Login terreno />} />
      <Route path="/terreno/*" element={<RutaProtegida roles={[ROLES.TECNICO]} login="/terreno/login"><Suspense fallback={<p>Cargando terreno…</p>}><PortalGamma /></Suspense></RutaProtegida>} />

      {/* Todo lo que está dentro exige sesión y comparte el Layout */}
      <Route element={<RutaProtegida><Layout /></RutaProtegida>}>
        <Route path="/" element={<Inicio />} />
        <Route path="/mi-cuenta/password" element={<CambiarPassword />} />
        <Route path="/resumen" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><Resumen /></RutaProtegida>} />
        <Route path="/facturas-clientes" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><FacturasCliente /></RutaProtegida>} />
        <Route path="/facturas-clientes/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorFacturaCliente /></RutaProtegida>} />
        <Route path="/facturas-clientes/:id" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><DetalleFacturaCliente /></RutaProtegida>} />
        <Route path="/facturas-clientes/:id/pagos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><PagosDocumento cliente /></RutaProtegida>} />
        <Route path="/presupuestos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ADMINISTRACION]}><Presupuestos /></RutaProtegida>} />
        <Route path="/presupuestos/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorPresupuesto key="nuevo" /></RutaProtegida>} />
        <Route path="/presupuestos/:id" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ADMINISTRACION]}><EditorPresupuesto /></RutaProtegida>} />
        <Route path="/servicios/tareas" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ADMINISTRACION]}><TareasServicio /></RutaProtegida>} />
        <Route path="/servicios/tareas/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorTareaServicio key="nuevo" /></RutaProtegida>} />
        <Route path="/servicios/tareas/:id/editar" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ADMINISTRACION]}><EditorTareaServicio /></RutaProtegida>} />
        <Route path="/tecnicos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR]}><Tecnicos /></RutaProtegida>} />
        <Route path="/obras" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR]}><Obras /></RutaProtegida>} />
        <Route path="/obras/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR]}><EditorObra key="nuevo" /></RutaProtegida>} />
        <Route path="/obras/:id/editar" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR]}><EditorObra /></RutaProtegida>} />
        <Route path="/obras/:id" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ADMINISTRACION]}><DetalleObra /></RutaProtegida>} />
        <Route path="/servicios/categorias" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ADMINISTRACION]}><CategoriasServicio /></RutaProtegida>} />
        {/* Los permisos de navegación acompañan las autorizaciones del backend. */}
        <Route path="/clientes" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><ListadoFichas key="clientes" tipo="clientes" /></RutaProtegida>} />
        <Route path="/clientes/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorFicha key="clientes-nuevo" tipo="clientes" /></RutaProtegida>} />
        <Route path="/clientes/:id/editar" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorFicha key="clientes-:id/editar" tipo="clientes" /></RutaProtegida>} />
        <Route path="/compras/proveedores" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><ListadoFichas key="proveedores" tipo="proveedores" /></RutaProtegida>} />
        <Route path="/compras/facturas-por-pagar" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><FacturasPorPagar /></RutaProtegida>} />
        <Route path="/compras/proveedores/:proveedor/documentos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><DocumentosProveedor /></RutaProtegida>} />
        <Route path="/compras/proveedores/:proveedor/documentos/:id/pagos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><PagosDocumento /></RutaProtegida>} />
        <Route path="/compras/proveedores/:proveedor/documentos/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorDocumentoProveedor /></RutaProtegida>} />
        <Route path="/compras/proveedores/:proveedor/documentos/:id/editar" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorDocumentoProveedor /></RutaProtegida>} />
        <Route path="/compras/proveedores/:proveedor/documentos/:id/comprobante" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><ComprobanteDocumentoProveedor /></RutaProtegida>} />
        <Route path="/compras/proveedores/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorFicha key="proveedores-nuevo" tipo="proveedores" /></RutaProtegida>} />
        <Route path="/compras/proveedores/:id/editar" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.ADMINISTRACION]}><EditorFicha key="proveedores-:id/editar" tipo="proveedores" /></RutaProtegida>} />
        <Route path="/inventario/categorias" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><Fichas key="categorias" tipo="categorias" /></RutaProtegida>} />
        <Route path="/inventario/articulos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><Articulos /></RutaProtegida>} />
        <Route path="/inventario/articulos/informe" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><InformeBodega /></RutaProtegida>} />
        <Route path="/inventario/entregas-tecnicos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><EntregasTecnicos /></RutaProtegida>} />
        <Route path="/inventario/entregas-tecnicos/:id" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><EntregasTecnicos /></RutaProtegida>} />
        <Route path="/inventario/recepciones-compra" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><RecepcionesCompra /></RutaProtegida>} />
        <Route path="/inventario/recepciones-compra/:id" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><RecepcionesCompra /></RutaProtegida>} />
        <Route path="/inventario/articulos/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><EditorArticulo key="nuevo" /></RutaProtegida>} />
        <Route path="/inventario/articulos/:id/editar" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><EditorArticulo key=":id/editar" /></RutaProtegida>} />
        <Route path="/inventario/articulos/:id/movimientos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><Cardex /></RutaProtegida>} />
        <Route path="/inventario/conteos" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><InventarioFisico /></RutaProtegida>} />
        <Route path="/inventario/conteos/:id" element={<RutaProtegida roles={[ROLES.ADMIN, ROLES.BODEGA]}><ConteoInventario /></RutaProtegida>} />
        <Route path="/admin/usuarios/nuevo" element={<RutaProtegida roles={[ROLES.ADMIN]}><CrearUsuario /></RutaProtegida>} />
        <Route
          path="/admin/usuarios"
          element={<RutaProtegida roles={[ROLES.ADMIN]}><Usuarios /></RutaProtegida>}
        />
        <Route
          path="/admin/auditoria"
          element={<RutaProtegida roles={[ROLES.ADMIN]}><Auditoria /></RutaProtegida>}
        />
      </Route>
      <Route path="*" element={<NoEncontrada />} />
    </Routes>
  );
}
