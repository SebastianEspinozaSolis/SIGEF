# Estructura del backend

Servidor Express que recibe las solicitudes del frontend, comprueba permisos y trabaja con PostgreSQL. El código se organiza por funcionalidad dentro de `src/modules/`.

## Arranque y configuración

| Archivo | Responsabilidad |
|---|---|
| `src/app.js` | Arranca Express, conecta las rutas de los módulos y aplica CORS, seguridad y manejo de errores. |
| `src/config.js` | Lee las variables de entorno y centraliza la configuración y los roles. |
| `src/db.js` | Comparte el pool de PostgreSQL y configura el tratamiento de fechas y la zona horaria. |
| `.env.example` | Plantilla de configuración. El `.env` local contiene los valores privados. |
| `package.json` / `package-lock.json` | Comandos, dependencias y versiones instaladas. |
| `.puppeteerrc.cjs` | Configuración de Puppeteer para generar PDF. |

Desde `backend/`: `npm run dev` inicia con recarga y `npm start` inicia el servidor normalmente.

## Organización de `src/`

```text
src/
├── app.js
├── config.js
├── db.js
├── middlewares/    Autenticación, autorización y límite de intentos de login
├── modules/        Rutas y lógica de cada funcionalidad
├── scripts/        Utilidades que se ejecutan de forma explícita
└── utils/          Validaciones y funciones compartidas
```

En cada módulo:

- `routes.js`: define las URL, aplica permisos, extrae datos de `req` y responde con `res`.
- `service.js`: recibe esos datos, ejecuta las reglas y consultas SQL y devuelve el resultado. No utiliza `req` ni `res`.

No hay una capa separada de repositorios: los servicios consultan PostgreSQL mediante `db.js`.

## Dónde buscar cada funcionalidad

Todas las carpetas de esta tabla están dentro de `src/modules/`.

| Área | Carpetas | Contenido |
|---|---|---|
| Acceso y administración | `auth`, `usuarios`, `roles`, `auditoria` | Login, cuentas, cambio de contraseña, anonimización y consulta del historial. |
| Alpha: fichas y artículos | `clientes`, `proveedores`, `categorias`, `articulos` | Datos comerciales, contactos, categorías y catálogo de artículos. |
| Alpha: inventario | `movimientos`, `inventario-fisico` | Cardex, stock, reversas, conteos y ajustes vinculados a un conteo. |
| Alpha: compras y entregas | `documentos-proveedor`, `recepciones-compra`, `entregas-tecnicos` | Documentos de compra, ingreso físico de materiales y entregas a técnicos. |
| Beta: presupuestos y obras | `presupuestos`, `obras`, `categorias-servicio`, `tareas-servicio` | Servicios, precios, checklist, presupuestos, asignación y cierre de obras. |
| Gamma: terreno | `gamma` | Descarga de datos, sincronización de hojas, consumos, presupuestos y firmas. |
| Finanzas | `facturas-cliente`, `pagos-documento` | Registro interno de facturas y notas de crédito de clientes; abonos de clientes y proveedores. |
| Consultas compartidas | `alertas`, `resumen`, `exportaciones` | Alertas, indicadores materializados y archivos PDF/Excel. |

Los módulos colaboran mediante consultas y funciones del backend; las carpetas no representan servidores independientes.

## Código compartido

| Lugar | Para qué sirve |
|---|---|
| `middlewares/auth.js` | Verifica JWT, usuario activo y roles permitidos. |
| `middlewares/limitarLogin.js` | Controla los intentos fallidos de acceso por IP y correo. |
| `utils/ErrorHttp.js` | Agrupa el estado HTTP, mensaje y detalles de los errores esperados. |
| `utils/validaciones.js`, `catalogos.js`, `contactos.js`, `ubicaciones.js` | Validaciones y operaciones comunes de fichas y catálogos. |
| `utils/decimales.js`, `importesDocumento.js`, `importesPresupuesto.js`, `formatoImportes.js`, `pagos.js` | Precisión decimal, cálculo y presentación de importes y saldos. |
| `utils/firmas.js` | Validación del formato de firmas recibido. |
| `utils/estadoTareasObra.js`, `bloqueoFacturacion.js` | Estado de las tareas y protección de información asociada a obras facturadas. |
| `scripts/crearAdmin.js` | Creación inicial de una cuenta administradora. |

## Recorrido de una solicitud

```text
Frontend → app.js → middleware → routes.js → service.js → PostgreSQL
                                              ↓
Frontend ← respuesta JSON o archivo ← resultado o ErrorHttp
```

Las consultas usan parámetros. Cuando una operación requiere varias escrituras, utiliza una misma conexión y confirma sus cambios y auditoría en una transacción; si falla, revierte y libera la conexión. Los PDF se generan con Puppeteer desde HTML del backend; Excel se genera con SheetJS.

## Base de datos y sincronización

Los archivos SQL están en `../db/`. `schema.sql` crea el modelo y `seed.sql` carga los catálogos iniciales. **El schema elimina y recrea tablas:** para una base existente se revisan los scripts de actualización correspondientes.

Gamma registra las confirmaciones en `operacion_sincronizada` para reconocer reenvíos sin volver a aplicar cambios. `operacion_base` permite comprobar que una hoja se actualiza desde su versión vigente. La auditoría conserva el historial de acciones y se gestiona por separado.

Las pruebas locales están en `tests/`, cuando están disponibles; no se ejecutan al iniciar el servidor. Esta guía describe la organización del código y no acredita la ejecución de pruebas ni el estado de una base instalada.
