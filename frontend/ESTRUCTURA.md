# Estructura del frontend

Aplicación React con Vite. Comparte una entrada para el ERP y el portal de terreno Gamma; las pantallas se organizan en `src/pages/` y reutilizan componentes, hooks y utilidades.

## Arranque y configuración

| Archivo | Responsabilidad |
|---|---|
| `index.html` | HTML inicial, contenedor de React e identificación de Gamma antes de cargar la aplicación. |
| `src/main.jsx` | Monta React con el navegador de rutas y el proveedor de autenticación. |
| `src/App.jsx` | Relaciona URL con pantallas, carga páginas bajo demanda y aplica rutas protegidas. |
| `src/config.js` | Define la URL del backend mediante `VITE_API_URL`. |
| `src/menu.js` | Agrupa las opciones del menú y los accesos rápidos por rol. |
| `src/roles.js` | Centraliza los nombres de los roles que entrega el backend. |
| `vite.config.js` | Configura React y la generación del service worker de Gamma. |
| `gammaPwa.js` | Plugin de compilación que genera `gamma-sw.js` con los recursos de terreno para uso sin conexión. |
| `package.json` / `package-lock.json` | Comandos, dependencias y versiones instaladas. |

Desde `frontend/`: `npm run dev` inicia el desarrollo, `npm run build` genera `dist/`, `npm run preview` permite revisar esa compilación y `npm run lint` revisa el código.

## Organización de `src/`

```text
src/
├── main.jsx / App.jsx        Entrada y rutas
├── config.js / roles.js     Configuración y nombres de perfiles
├── menu.js                  Navegación y accesos rápidos
├── Theme.css                Estilos generales
├── api/                     Cliente HTTP compartido
├── assets/                  Imágenes y recursos importados
├── components/              Elementos reutilizables de la interfaz
├── context/                 Sesión y autenticación
├── hooks/                   Lecturas, listados y borradores
├── pages/                   Pantallas por área
└── utils/                   Funciones compartidas y soporte offline
```

## Dónde buscar cada pantalla

Todas las carpetas de esta tabla están dentro de `src/pages/`.

| Lugar | Contenido principal |
|---|---|
| Raíz de `pages/` | `Login`, `Inicio`, `CambiarPassword` y `NoEncontrada`. |
| `admin/` | Creación y gestión de usuarios y consulta de auditoría. |
| `alpha/` | Artículos, clientes, proveedores, documentos de compra, pagos, recepciones, entregas, Cardex e inventario físico. |
| `beta/` | Presupuestos, obras, técnicos, catálogo de servicios y tareas, facturas de clientes y resumen gerencial. |
| `gamma/` | Portal de terreno, hojas por unidad contratada, captura de firmas, instalación y avisos de continuidad. |

Los estilos específicos acompañan a las páginas de su área. Las URL se definen en `App.jsx`: el nombre de una carpeta no determina la dirección web. Las rutas antiguas de Alpha, Beta y Gamma se traducen mediante `utils/rutas.js`.

## Elementos compartidos

| Lugar | Para qué sirve |
|---|---|
| `api/cliente.js` | Envía solicitudes al backend, incorpora la sesión y gestiona respuestas, errores y descargas. |
| `context/AuthContext.jsx` | Proporciona usuario y sesión, login, logout y cierre por inactividad del ERP. |
| `components/Layout.jsx`, `RutaProtegida.jsx` | Estructura del ERP y acceso a las pantallas según sesión y rol. |
| `components/Paginacion.jsx`, `SelectorPaginado.jsx`, `ErrorCarga.jsx` | Paginación, selección de registros y presentación de errores de carga. |
| Otros archivos de `components/` | Alertas, gráficos, resúmenes, descarga Excel y visualización de firmas y conformidad. |
| `hooks/useRegistro.js` | Consulta y recarga de datos, evitando publicar respuestas de consultas anteriores. |
| `hooks/useListado.js` | Búsqueda y paginación sobre las consultas compartidas. |
| `hooks/useBorradorGamma.js` | Lectura y guardado ordenado de borradores de terreno. |
| `utils/importes.js`, `fechas.js`, `movimientos.js`, `firmas.js` | Presentación de importes y fechas, datos de movimientos y codificación de firmas. |
| `utils/sesion.js`, `rutas.js` | Credenciales de cada área y compatibilidad de direcciones antiguas. |

## Gamma y almacenamiento local

| Archivo | Responsabilidad |
|---|---|
| `src/pages/gamma/PortalGamma.jsx` | Organiza las vistas de terreno y las acciones de descarga y sincronización. |
| `src/pages/gamma/HojaTarea.jsx` | Formulario de avance, checklist y materiales de una unidad contratada. |
| `src/pages/gamma/Firma.jsx` | Captura de trazos de firma en pantalla. |
| `src/utils/gammaOffline.js` | IndexedDB, datos descargados, borradores y cola de operaciones por usuario. |
| `src/utils/hojasTerreno.js` | Obtiene el estado efectivo de las unidades desde datos descargados y operaciones locales. |
| `src/utils/continuidadGamma.js` | Avisos a las 80 operaciones o seis días y bloqueo de nuevas operaciones a las 100 o siete días. |
| `src/utils/almacenamientoGamma.js` | Consulta el uso y la cuota estimada del sitio y solicita almacenamiento persistente. |
| `src/pages/gamma/ContinuidadGamma.jsx` | Presenta los avisos de continuidad y el panel de almacenamiento. |
| `src/utils/gammaPwa.js` | Gestiona la invitación de instalación en el navegador; es distinto del plugin de compilación de la raíz. |
| `public/gamma.webmanifest` e iconos | Identidad y recursos de instalación de la PWA. |

El service worker guarda recursos de la aplicación; los datos de trabajo se guardan en IndexedDB. La sincronización se solicita desde la interfaz y conserva el identificador de cada operación para sus reintentos.

ERP y Gamma usan credenciales separadas (`token` y `gamma-token`). El ERP cierra por 40 minutos de inactividad; Gamma mantiene la vigencia de su JWT. El cierre voluntario elimina ambas credenciales y conserva los datos locales de trabajo.

## Recorrido de una operación

```text
Pantalla → hook o api/cliente.js → backend → resultado → estado de React → pantalla

Terreno sin conexión → borrador o cola en IndexedDB → sincronización → backend
```

El frontend presenta los formularios y controles de navegación; el backend vuelve a validar los permisos y las reglas de negocio. Los PDF y Excel se solicitan al backend, donde se generan.

`dist/` contiene la compilación y `node_modules/` las dependencias: no se editan manualmente. Las pruebas locales se encuentran en `tests/`, cuando están disponibles; son independientes del arranque de la aplicación.
