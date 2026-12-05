# Guía rápida del backend

Esta guía describe el código actual. Las verificaciones mencionadas son evidencia histórica limitada a los escenarios indicados; esta revisión documental no vuelve a ejecutar pruebas ni acredita el estado de la base instalada. Para actualizar una base con datos, revisar sus cambios pendientes sin ejecutar `db/schema.sql`, que elimina y recrea el esquema.

## Baja definitiva de usuarios

`GET /api/usuarios` devuelve `{ registros, total, pagina, limite }`. Admite `q` (nombre completo, RUT con o sin puntuación y correo), `rol`, `estado`, `pagina` y `limite` (máximo 100, por defecto 20). Conteo y filas comparten filtros parametrizados. Los usuarios anonimizados devuelven RUT y correo nulos; sus sustitutos internos no se buscan por esos campos.

`POST /api/usuarios/:id/anonimizar` es exclusivo del Administrador General y exige `confirmacion: "ANONIMIZAR"`. La cuenta debe estar Inactiva, ser ajena al responsable y no tener obras En proceso/Suspendida ni saldo asignado por USO_INTERNO. Se reutiliza el cálculo de consumos y reversas del Cardex.

En una transacción se reemplazan RUT, nombres, apellidos, correo y credencial; se conserva ID, rol y relaciones. Las auditorías de esa ficha conservan sus metadatos, estado e identificadores, retirando sus snapshots personales. El estado Anonimizado no admite reactivación. Una reversa de consumo no puede reabrir asignaciones a ese usuario. Si se reincorpora, se crea otra cuenta sin reasociar el historial anterior.

Para una base existente, ejecutar `db/actualizar_estado_usuario_anonimizado.sql` antes del despliegue. Solo amplía el CHECK; no anonimiza personas ni recrea tablas. `schema.sql` incorpora el estado para instalaciones nuevas y no debe ejecutarse sobre una base con datos.

Alcance: ficha de cuenta y sus auditorías estructuradas. No busca identidades en textos libres de otras entidades ni elimina evidencias de firma con su propio ciclo de conservación, copias externas o datos de dispositivos. No garantiza anonimización de todo contenido del sistema.

El backend recibe las peticiones del frontend, comprueba permisos y trabaja con PostgreSQL.

`config.js` obtiene los orígenes del frontend desde `CORS_ORIGINS`, separados por comas.
En desarrollo admite por defecto `http://localhost:5173` y `http://127.0.0.1:5173`;
en producción exige configurarlos explícitamente. `app.js` compara el origen exacto,
responde los preflight autorizados y rechaza los demás con 403. Las peticiones sin
`Origin` conservan las comprobaciones habituales de autenticación y permisos.

Administrador General tiene acceso a todas las funcionalidades del ERP, incluidos compras,
inventario, presupuestos, obras, facturación, reportes, usuarios y auditoría. Gamma permanece
exclusivo del Técnico. Este acceso conserva las validaciones de negocio de cada operación.

Administración y Administrador General crean, editan y deciden presupuestos pendientes, y mantienen categorías y datos comerciales de tareas. Supervisor consulta presupuestos aprobados, categorías y tareas; mantiene checklists con Administrador General. El acceso a presupuestos no concede a Administración permisos para gestionar obras.

## Intentos de inicio de sesión

`middlewares/limitarLogin.js` usa **express-rate-limit 8.7.5** solo en `POST /api/auth/login`.
Las constantes `VENTANA_MINUTOS` y `MAX_INTENTOS_FALLIDOS`, al inicio del archivo, permiten
cambiar los valores actuales: cinco fallos por combinación de IP y correo durante cinco minutos.
El correo se normaliza igual que en el login; IPv6 se agrupa por red mediante la librería.
Otra cuenta desde la misma IP tiene su propio contador. Un acceso correcto borra los fallos
de esa combinación; los errores internos del servidor no cuentan como fallos de credenciales.

Después de cinco fallos se devuelve HTTP 429 con `{ mensaje, reintentar_en_segundos }` y
la cabecera `Retry-After`. Se espera lo que reste de la ventana, sin prolongarla con nuevos
intentos bloqueados. También se comprueba el límite antes de validar una contraseña correcta.
Las solicitudes simultáneas se cuentan provisionalmente mientras se resuelven.

Los contadores están en RAM, vencen automáticamente y desaparecen al reiniciar Node. Esta
configuración corresponde a una sola instancia; no añade tablas ni un almacén compartido.
En desarrollo se utiliza la IP de la conexión local. Antes de publicar detrás del proxy de
Render, debe comprobarse la topología y configurar `trust proxy` en `app.js` para ese proxy;
no se activa a ciegas ni se confía directamente en un `X-Forwarded-For` enviado por el cliente.

## Fechas y zona horaria

Los cálculos de documentos y saldos utilizan `tasa_iva` guardada en cada documento. Las NC copian la tasa de la factura original al registrarse; JavaScript, consultas SQL, vista materializada y comprobantes usan esa tasa. El 19 % permanece como regla predeterminada para nuevas compras y facturas del MVP, sin habilitar edición de IVA al usuario.

Las fechas con hora del schema usan `TIMESTAMPTZ`; `db.js` configura cada conexión con `America/Santiago`. Los reportes agrupan meses con `AT TIME ZONE 'America/Santiago'`, sin depender de la zona del servidor. Las columnas `DATE` de emisión, vencimiento y pago se devuelven como texto `AAAA-MM-DD` mediante el parser de pg para evitar desplazamientos de calendario en Node.

Gamma conserva el contrato offline de fecha de servicio `AAAA-MM-DD`: el backend la convierte explícitamente a medianoche de Santiago al guardar la hoja. No se cambia la huella de las operaciones pendientes ni la duración de los JWT. Las conversiones de datos anteriores deben interpretar sus horas en la zona que realmente tenían; la base local se convirtió desde America/Santiago conservando sus fechas y horas locales.

## Abonos y alertas de facturas de clientes

El menú principal incluye `obras-por-cerrar` para Supervisor de Obras y Administrador General, y `presupuestos-pendientes` para Administración y Administrador General. La primera consulta obras En proceso con al menos una tarea contratada y todas sus hojas Completadas; no exige firma para avisar ni finaliza automáticamente. La segunda consulta presupuestos Pendientes. Ambas se consultan en vivo, muestran cinco registros por página y enlazan al detalle existente. El backend verifica permisos por tipo.

`modules/pagos-documento/service.js` reutiliza `pago_documento` para proveedores y clientes. Para una factura de cliente obtiene el total reconstruido mediante `facturas-cliente/service.js`; las NC de monto y abonos se restan al saldo. Admite pagos parciales y completos en pesos enteros. La factura se bloquea antes de consultar su saldo, igual que al registrar una NC; pagos concurrentes no pueden superar lo pendiente. Pago y auditoría se confirman juntos y el UUID impide duplicar reintentos. Las notas de crédito no reciben abonos. Listado e historial conservan el endpoint `/api/pagos-documento/:id`, restringido a Administración/Administrador General.

`modules/alertas/service.js` añade `clientes-por-vencer` y `clientes-vencidas`. Consulta saldos en vivo, con vencimientos entre hoy y siete días o anteriores a hoy, según America/Santiago. Excluye facturas saldadas, devuelve días restantes y pagina cinco registros. `utils/pagos.js` contiene `totalFacturaClienteSql`, que replica el precio histórico, las reversas y el redondeo al peso del cálculo de factura. No se añaden vistas ni columnas para estas alertas. Los indicadores del resumen materializado siguen siendo independientes.

## Redondeo de CLP

`utils/importesDocumento.js` redondea al peso cada subtotal de línea, cada descuento sucesivo y el IVA antes de sumar. Restar un descuento utiliza el descuento redondeado, no el neto redondeado: sobre $101, un 50 % descuenta $51 y deja $50. La API conserva cadenas con `.00` por compatibilidad; no representa centavos adicionales. Las cantidades, porcentajes y horas siguen admitiendo sus decimales. Costos unitarios y PMP conservan precisión interna; los importes calculados de obra y resumen se redondean por movimiento antes de acumular.

`utils/pagos.js` replica las etapas en SQL para saldos, alertas y resumen. Las boletas conservan el total bruto y desglosan neto/IVA en pesos. Las NC nuevas y los pagos nuevos exigen pesos enteros; los abonos históricos no se reescriben. Como los documentos reconstruyen sus importes, los comprobantes existentes también reflejan la regla actual al consultarse.

`node src/scripts/crearVistasResumen.js --actualizar-importes` recompone únicamente las vistas materializadas de documentos y movimientos y refresca el conjunto en una transacción. No ejecuta `DROP SCHEMA` ni modifica documentos, abonos, stock o tablas de negocio. `tests/redondeoClp-postgres.cjs` verifica coincidencia entre SQL y JavaScript con tablas TEMP y casos de cantidades/porcentajes fraccionarios.

## Facturas de clientes desde obras

`modules/facturas-cliente/routes.js` publica `/api/facturas-cliente` para Administrador General y Administración. El supervisor finaliza la obra, pero no registra su factura. `service.js` lista obras finalizadas sin factura, previsualiza, confirma una factura por obra, reconstruye el comprobante y registra notas de crédito globales de monto. El PDF usa `modules/exportaciones/service.js` y Puppeteer existentes.

Se reutiliza `documento_tributario`: cliente, obra, folio, emisión, vencimiento, descuento general e IVA 19 %. No se insertan líneas en `detalle_documento` ni se añaden tablas/columnas. Los servicios se obtienen del detalle del presupuesto aprobado; los materiales son todos los EGRESO de la obra menos sus REVERSA, con `precio_lista_vigente` dividido por 1,19. Los totales usan enteros escalados, redondeo por línea y descuento general antes del IVA. Un presupuesto antiguo sin detalle debe revisarse antes de facturar.

La confirmación bloquea presupuesto, obra, cliente y artículos relacionados, serializa el folio y conserva el UUID de reintento en auditoría. La factura se reconstruye desde los orígenes protegidos: `utils/bloqueoFacturacion.js` impide cambios a obra/movimientos facturados; los presupuestos aprobados ya son inmutables. Los servicios de clientes/artículos protegen RUT, razón social, nombre y unidad que aparecen en comprobantes. Los precios actuales del catálogo, stock y otros campos operativos no se congelan. La reversa toma el bloqueo de la obra antes del artículo, igual que la factura.

`POST /:id/notas-credito` exige folio, fecha, motivo y rebaja neta en pesos enteros. Guarda otra fila con `id_documento_referencia`, `monto_neto_correccion` e IVA 19 %, sin cambiar factura original ni stock. Bloquea la factura, controla rebajas acumuladas y saldo tras abonos y reconoce reintentos. GET `/:id` devuelve totales, notas aplicadas y saldo por cobrar. Los abonos de clientes se registran con pagos-documento; el resumen incorpora saldos y abonos desde sus vistas materializadas.

Es un registro interno: no integra emisión tributaria SII. Comprobaciones: `node --test tests/facturasCliente.test.js`; `node tests/facturasCliente-postgres.cjs` usa exclusivamente tablas TEMP para factura, NC, reintentos y bloqueos. No ejecutar `schema.sql` para habilitar este módulo.

## Archivos y carpetas principales

| Lugar | Para qué sirve |
|---|---|
| `.env` | Guarda la configuración local: puerto, conexión a la base y secreto del JWT. No se sube a Git. |
| `.env.example` | Plantilla para crear el `.env`, sin credenciales reales. |
| `package.json` | Indica las dependencias y los comandos para iniciar el backend. |
| `package-lock.json` | Registra las versiones exactas de las dependencias instaladas. |
| `node_modules/` | Contiene las librerías instaladas con npm. No se edita manualmente. |
| `src/` | Reúne el código de la aplicación. |
| `tests/` | Contiene pruebas automáticas; no se ejecutan al iniciar el servidor. |

## Dentro de `src/`

| Lugar | Para qué sirve |
|---|---|
| `app.js` | Crea el servidor Express, conecta los módulos, aplica middlewares generales y responde a errores. |
| `config.js` | Carga el `.env` y centraliza la configuración y los nombres de roles. |
| `db.js` | Crea y comparte el pool de conexiones a PostgreSQL. |
| `middlewares/` | Controles que se ejecutan antes de una operación. |
| `middlewares/auth.js` | Verifica el JWT y el estado del usuario; también comprueba los roles permitidos. |
| `middlewares/limitarLogin.js` | Limita intentos de login por IP y correo; reúne el plazo y el máximo de fallos configurables. |
| `modules/` | Agrupa las funcionalidades del sistema en carpetas. |
| `utils/` | Funciones y herramientas compartidas por varios módulos. |
| `utils/formatoImportes.js` | Formato de presentación CLP en pesos enteros para PDF. Excel aplica formato visual sin decimales a sus celdas monetarias numéricas, conservando el valor exportado. |
| `utils/firmas.js` | Valida firmas vectoriales de Gamma comprimidas como texto gzip/Base64, con límites de tamaño y puntos; conserva compatibilidad con PNG anteriores. |
| `utils/contactos.js` | Valida y normaliza nombre, RUT, cargo, correo y teléfono de contactos de clientes y ejecutivos de proveedores. Las reglas de listas, identificadores y pertenencia permanecen en cada servicio. |
| `utils/decimales.js` | Convierte decimales no negativos ya validados a enteros con BigInt. Documentos de proveedor y recepciones comparten esta conversión; sus fórmulas y redondeos permanecen en cada servicio. |
| `utils/validaciones.js` | Reglas para validar y normalizar RUT, nombres, correo y contraseña. |
| `utils/ErrorHttp.js` | Permite que un servicio lance un error con estado y mensaje; `app.js` lo convierte en respuesta. |
| `scripts/crearAdmin.js` | Crea el administrador inicial desde una terminal: recibe el correo y pide la contraseña oculta y su confirmación; valida los datos y no sobrescribe cuentas existentes. |
| `scripts/crearDatosPrueba.js` | Carga manualmente 3 clientes, 2 proveedores, 6 artículos, 3 presupuestos y una obra ficticios. Requiere seed actualizado, administrador activo y `tecnico@fyag.cl` creado con `crearUsuariosPrueba.js`. Reutiliza servicios y auditoría; los ingresos iniciales pasan por Cardex con claves de reintento estables. |

Desde `backend`, ejecutar `node src/scripts/crearDatosPrueba.js` para cargar ejemplos. Si el administrador tiene otro correo, enviarlo como argumento: `node src/scripts/crearDatosPrueba.js correo@example.com`. Usa la base indicada en `.env`; está pensado para desarrollo y no se ejecuta al iniciar el servidor. No crea usuarios ni documentos tributarios.

Los ejemplos se reconocen por `[PRUEBA]`, RUT fijos y códigos `DEMO-ART-...`. Una nueva ejecución conserva las fichas, presupuestos y estados existentes; no repite los ingresos iniciales ni restaura material ya consumido. Cada operación se confirma por separado con su auditoría: si la carga falla, los pasos anteriores quedan guardados y se puede reintentar. No borra datos ni recrea tablas.

## Módulos actuales

### Gamma: terreno

`src/modules/gamma/routes.js` restringe descarga y sincronización al técnico autenticado. `service.js` consulta sus obras y entregas, recibe firmas, registra hojas/checklists/consumos y presupuestos preliminares. Reutiliza Cardex y auditoría, sin nuevas tablas. El detalle de datos, bloqueos e idempotencia está en [GAMMA.md](GAMMA.md). `tests/gamma.test.js` usa SQL simulado, sin escribir en PostgreSQL.

### Exportaciones

`src/modules/exportaciones/service.js` genera HTML/CSS de informes, PDF con Puppeteer y Excel con SheetJS. Reutiliza los servicios de consulta, sin modificar cálculos ni guardar archivos en la base. Las rutas permanecen en sus módulos originales:

| Ruta | Contenido |
|---|---|
| `GET /api/documentos-proveedor/:proveedor/:id/pdf` | Comprobante interno con proveedor, fechas, materiales, descuentos, IVA, total, pagos y saldo. Valida la pertenencia al proveedor. |
| `GET /api/resumen/exportar/pdf?mes=AAAA-MM` | Resumen completo del mes con indicadores, gráficos y tablas; saldos y stock actuales. |
| `GET /api/resumen/exportar/xlsx?mes=AAAA-MM` | Libro Excel con hojas Informe, Indicadores, Compras, Presupuestos, Obras, Movimientos, Stock critico, Vencimientos y Materiales. |

Acceden Administrador General y Administración. Las respuestas son adjuntos binarios con `Cache-Control: no-store`. El resumen usa `obtener(filtros, true)`: exporta todas las filas de materiales, stock crítico y próximos vencimientos, no solo las páginas o diez ejemplos visibles. Un informe de más de 10.000 filas devuelve 413, sin truncarlo silenciosamente. Se reutiliza el filtro de mes; cliente/técnico/estado siguen pendientes.

El PDF se renderiza con JavaScript desactivado, solicitudes de red abortadas y textos escapados. El navegador se cierra al terminar, incluso ante errores; se admiten hasta dos PDF concurrentes. Excel usa `json_to_sheet`, columnas dimensionadas y autofiltros; textos de usuarios se mantienen como texto, sin convertirlos en fórmulas. Los importes con más de quince dígitos significativos se conservan como texto para no perder precisión.

Dependencias: Puppeteer y SheetJS CE 0.20.3 desde el CDN oficial de SheetJS, declaradas en `package.json` y su lock. Ejecutar `npm install` desde backend. `.puppeteerrc.cjs` configura la descarga de Chrome en `node_modules/.cache/puppeteer`, excluido por node_modules. En infraestructura Linux se deben cubrir los requisitos del navegador de Puppeteer antes del despliegue; no se desactiva su sandbox en el código.

Verificación de desarrollo: Excel real escrito y leído con SheetJS, PDF real generado con Chrome y datos ficticios, revisión de captura del comprobante y prueba de fechas DATE nativas de pg. Las pruebas automáticas no requieren acceder a la base instalada.

### Resumen de gestión

`src/modules/resumen/routes.js` expone GET `/api/resumen?mes=AAAA-MM&pagina=1` para Administrador General y Administración. `service.js` consulta exclusivamente seis vistas materializadas: indicadores, compras por mes, presupuestos, movimientos, obras, stock crítico, vencimientos, materiales y resultado comercial parcial por obra. El mes predeterminado usa el calendario de Santiago y los materiales se paginan de 20 en 20.

Compras considera ingresos documentados netos de correcciones; presupuestos se clasifican por estado actual y mes de emisión; servicios realizados considera obras finalizadas por mes de cierre. No se suman cantidades de artículos/unidades diferentes. Cuentas por cobrar y pagar incluyen abonos y NC. El resultado comercial no representa una contabilidad completa de costos de mano de obra.

Consultar y exportar conservan la instantánea; actualizar exige POST `/api/resumen/actualizar`, con intervalo mínimo de cinco minutos. PDF/Excel y detalle por obra están implementados. «Resumen materializado» describe instalación y actualización atómica.

### Pagos de documentos

`src/modules/pagos-documento/routes.js` expone GET y POST `/api/pagos-documento/:id` para Administrador General y Administración: consulta saldo e historial paginado y registra monto, fecha de pago, observaciones opcionales e `id_operacion` UUID. Acepta facturas/boletas de proveedor y facturas de cliente; guías y NC no reciben abonos. Los montos nuevos son pesos enteros y la fecha no puede ser futura.

El servicio bloquea el documento, recalcula saldo descontando abonos y NC, y guarda pago y auditoría juntos. El UUID reconoce reintentos iguales y rechaza reutilizaciones con otros datos o responsable. No hay edición/eliminación de pagos ni selección de cuenta bancaria del proveedor por abono.

`pago_documento` guarda cada abono. `estado_pago` es un resultado calculado (Pendiente, Parcialmente pagada, Pagada o No aplica), no una columna documental. La bandeja `/api/pagos-documento/por-pagar` y su Excel reúnen facturas pendientes de proveedores.

### Beta: presupuestos y obras

| Carpeta | Responsabilidad |
|---|---|
| `src/modules/categorias-servicio/` | Listar, crear y editar los tipos de servicio existentes en el schema. |
| `src/modules/presupuestos/` | Presupuestos con categoría obligatoria y tareas, total calculado, selector limitado de clientes, edición de Pendiente y aprobación/rechazo. |
| `src/modules/obras/` | Obras desde presupuestos aprobados, técnico activo, estados iniciales y consulta de egresos netos de reversas. |

Cada carpeta conserva `routes.js` para URLs/permisos y `service.js` para validaciones, consultas y auditoría transaccional. Administración y Administrador General gestionan presupuestos y categorías; Supervisor consulta presupuestos aprobados y gestiona obras con Administrador General. Administración puede consultar la ficha de obra. El cierre comprueba hojas por unidad contratada y respaldo de consumos. El contrato para el frontend está en [BETA.md](BETA.md).

| Carpeta en `modules/` | Qué contiene |
|---|---|
| `auth/` | Login, consulta del usuario autenticado y cambio de su propia contraseña. |
| `usuarios/` | Listado, creación y activación/desactivación de usuarios. |
| `roles/` | Consulta de los roles disponibles. |
| `auditoria/` | Registro de acciones y consulta del historial para el Administrador General. |
| `clientes/` | Listado, alta y edición de fichas de clientes mandantes. |
| `proveedores/` | Listado, alta y edición de proveedores. |
| `categorias/` | Listado, alta y edición de categorías de artículos. |
| `articulos/` | Catálogo editable y consulta de saldos/PMP, búsqueda y stock crítico. |
| `inventario-fisico/` | Conteos por artículo, diferencias contra el stock registrado y cierre del conteo. |

Cada módulo tiene dos archivos:

- **`routes.js`:** define las URL y permisos, recibe `req` y responde con `res`. Llama al servicio.
- **`service.js`:** realiza las validaciones, consultas y operaciones. Recibe datos y devuelve resultados, sin usar `req` ni `res`.

## Cómo se conectan

```text
Frontend → app.js → routes.js → middlewares de la ruta → service.js → PostgreSQL
```

El resultado vuelve a la ruta, que lo envía al frontend. Si el servicio lanza un error, el manejador de `app.js` responde.

**Pool y client:** `pool.query()` sirve para consultas independientes. Para guardar una operación y su auditoría juntas, se obtiene un `client` del pool: `BEGIN` inicia la transacción, `COMMIT` confirma todo y `ROLLBACK` lo deshace si falla. Al terminar, `release()` devuelve la conexión al pool.

## Alpha: catálogos e inventario

Los módulos usan `routes.js` y `service.js`. `utils/catalogos.js` reúne validaciones de texto, identificadores y paginación; reutiliza la normalización existente. No se agregan dependencias. La ampliación de proveedores descrita abajo sí actualiza su definición en `db/schema.sql`.

| Prefijo | Operaciones |
|---|---|
| `/api/clientes` | GET listado, POST alta, PUT `/:id` edición completa de campos editables |
| `/api/proveedores` | GET listado, POST alta, PUT `/:id` edición completa de campos editables |
| `/api/categorias` | GET listado, POST alta, PUT `/:id` edición del nombre |
| `/api/articulos` | GET catálogo, POST alta, PUT `/:id` edición completa de campos editables |
| `/api/articulos/:id/cardex` | GET historial paginado del artículo; no registra ni modifica movimientos |

**Permisos del backend:** clientes/proveedores permiten Administrador General y Administración. Categorías de artículos, artículos, Cardex e inventario físico permiten Administrador General y Bodega. Administración no accede al catálogo ni al inventario físico. Todos requieren sesión activa; el frontend acompaña estos permisos.

Listados: `q`, `pagina` (inicia en 1), `limite` (20 por defecto, máximo 100). Respuesta `{ registros, total, pagina, limite }`. Clientes/proveedores buscan por RUT o razón social, categorías por nombre. La búsqueda por RUT usa el texto almacenado sin puntos. Artículos buscan por nombre/código interno/barras y admiten `id_categoria`, `activo=true|false` y `critico=true`; filtro vacío significa todos. Los valores van parametrizados; los comodines escritos por el usuario se buscan literalmente.

Campos requeridos de proveedor: RUT válido, razón social, dirección, región, comuna y ciudad. Del cliente: RUT, razón social, dirección, región, comuna y ciudad; giro comercial es obligatorio. Los contactos se guardan en contacto_cliente, clasificados por area. Los campos opcionales vacíos se guardan como NULL. Para artículos se exige código interno, nombre, categoría, unidad y mínimo no negativo con hasta tres decimales. Barras, ubicación, bodega o sector y precio de lista son obligatorios. Las unidades se seleccionan de UN, M, M2, M3, KG y L, validadas por el backend. Se puede cambiar el indicador `activo`; no hay eliminación física de fichas.

### Ficha ampliada de proveedores

Regiones y comunas se consultan en PostgreSQL: `region` y `comuna`. GET `/api/clientes/regiones` y `/api/proveedores/regiones` devuelven `{ id_region, nombre }`; GET `/api/clientes/comunas?id_region=...` y `/api/proveedores/comunas?id_region=...` devuelven `{ id_comuna, id_region, nombre }`. Conservan los permisos de cada ficha. `backend/src/utils/ubicaciones.js` comparte estas consultas parametrizadas; se retiró el catálogo fijo `regiones.js`. Los selectores son dependientes: cambiar región limpia la comuna, se descartan respuestas antiguas y se permite reintentar errores de carga. Solo se envía y guarda `id_comuna`; el listado obtiene `comuna`, `id_region` y `region` mediante JOIN. Ciudad sigue siendo texto libre. Las FK rechazan comunas inexistentes y la operación y auditoría siguen siendo atómicas.

`proveedor` y `cliente` guardan `id_comuna` como FK y `ciudad` como texto. La región se deriva de la comuna. `datos_bancarios_proveedor` tiene PK propia `id_datos_bancarios`, FK obligatoria `id_proveedor`, los cuatro datos bancarios obligatorios (`banco`, `tipo_cuenta`, `numero_cuenta`, `email_pagos`) y `activo BOOLEAN NOT NULL DEFAULT TRUE`. La relación es cero a muchas cuentas por proveedor. Correo se valida y pasa a minúsculas; número de cuenta es texto para conservar ceros iniciales. No se impone unicidad nueva al número de cuenta.

GET devuelve `cuentas_bancarias: []` y `ejecutivos: []`, mediante agregaciones JSON que no duplican filas del listado. POST y PUT exigen una lista explícita `cuentas_bancarias`, vacía si no se agregan cuentas y con máximo técnico de 50 entradas por petición. Cada entrada contiene los cuatro campos, `activo` booleano (predeterminado true si se omite) e `id_datos_bancarios` solo cuando ya existe. Se rechazan IDs repetidos y cuentas de otro proveedor. Las cuentas omitidas en una edición se conservan sin cambios; no existe eliminación de cuentas guardadas. Inactivar una cuenta conserva su ID y datos. Todo se guarda con la auditoría anterior/nueva en la transacción del proveedor y bajo el bloqueo de su cabecera. Los pagos están implementados, pero no seleccionan cuenta bancaria ni la inactivan automáticamente. La cuenta actual es editable y la auditoría conserva sus cambios.

`ejecutivo_comercial` tiene FK a `proveedor`, ID propio y `nombre`, `rut`, `cargo`, `email`, `telefono`. Un proveedor puede tener cero o varios ejecutivos; si se agrega uno, sus cinco campos son obligatorios. Los RUT se normalizan y validan; no se repiten dentro del mismo proveedor, pero pueden aparecer en otros. Los correos se validan y normalizan; teléfono admite texto de hasta 30 caracteres. El límite técnico de la API es 50 ejecutivos por ficha.

POST y PUT reciben la ubicación y una lista explícita `ejecutivos` (vacía si no hay contactos). Los ejecutivos existentes conservan `id_ejecutivo`; los nuevos no lo envían. No se acepta un ID de otro proveedor. Quitar un ejecutivo de la lista lo elimina al guardar, a diferencia de las cuentas bancarias que se conservan. La auditoría conserva los valores anteriores y nuevos. Ficha, cuentas, ejecutivos y auditoría comparten la transacción. Omitir la lista produce error, evitando borrados accidentales por un payload incompleto.

El cambio a múltiples cuentas está definido en `db/schema.sql` y requiere adaptar la base instalada antes de utilizar el código nuevo. No se crearon migraciones ni se ejecutó SQL durante esta entrega, por decisión del usuario. No ejecutar `schema.sql` como actualización: elimina el esquema. Una adaptación futura deberá conservar las cuentas actuales y asignarles ID propio y estado activo. `tests/proveedores-cuentas.test.js` comprueba el contrato y las transacciones con conexiones simuladas, sin leer credenciales ni modificar PostgreSQL; ejecutar `node --test tests/proveedores-cuentas.test.js` desde backend.

### Contactos de clientes por área

`contacto_cliente` almacena los contactos de ambas áreas con `id_contacto`, FK `id_cliente`, `area`, `nombre`, `rut`, `cargo`, `email` y `telefono`. CHECK admite Proyecto o Finanzas y `UNIQUE (id_cliente, area, rut)` impide repetir un RUT dentro de la misma área del cliente. La API conserva `contactos_proyecto` y `contactos_finanzas`, con un máximo de tres por área. Las consultas y escrituras filtran por cliente y área para impedir modificar contactos ajenos o moverlos entre apartados por su ID.

GET `/api/clientes` incluye dos listas: `contactos_proyecto` y `contactos_finanzas`. POST y PUT requieren ambas listas explícitas; pueden estar vacías, sin inventar un mínimo obligatorio por área. Cada contacto agregado exige sus cinco datos. Se validan RUT, correo y longitudes; correo en minúsculas y RUT sin puntos. El máximo es tres contactos por área. Los IDs existentes se conservan y deben pertenecer al cliente y al área correspondiente; un ID de proyectos no se utiliza para modificar finanzas. Al quitar un contacto y guardar, se elimina de `contacto_cliente` y la auditoría conserva el valor anterior.

La ficha se bloquea durante la edición y ambos grupos se guardan con la misma transacción y auditoría. Un error de finanzas revierte también los cambios de proyectos y de la ficha. Se mantienen los permisos existentes. La ubicación ya presente en `schema.sql` se conecta al backend y al formulario. Esta modificación no agrega datos del representante legal: ese punto de la especificación sigue pendiente. No se generan migraciones ni se ejecuta SQL; adaptar la base instalada es un paso separado, sin reiniciarla con `schema.sql`.

Stock disponible y alerta se calculan en SQL: `stock_actual - stock_comprometido`, alerta cuando es menor o igual al mínimo (también para mínimo cero). Los saldos y PMP no son editables desde estas rutas; se rechaza su envío. `precio_lista` es obligatorio, editable manualmente y se expone en el catálogo; ingresos y PMP no lo actualizan automáticamente.

Altas y ediciones guardan auditoría con el mismo client; las ediciones bloquean la fila para capturar el valor anterior real. El responsable proviene de `req.user.id_usuario`. Duplicados producen 409, datos inválidos 400 e IDs inexistentes 404. Compras, movimientos, PMP, asignaciones y reversas se gestionan en sus módulos. No hay versionado del catálogo ni políticas automáticas de conservación. La auditoría de ediciones no equivale a versionado del catálogo.

## Inventario físico: conteo sin ajustes automáticos

Decisión expresa del usuario: el conteo solo registra evidencia y muestra diferencias para que el empleado gestione el cambio posteriormente. Sustituye el ajuste automático descrito en el informe. No modifica stock actual, comprometido, Cardex ni PMP; no aplica ajustes desde el conteo; el registro manual AJUSTE pertenece a movimientos. Ingresos y correcciones calculan PMP desde movimientos, independientemente del conteo.

Acceso en todas las rutas: Bodega/Logística y Administrador General, con sesión activa.

| Ruta | Operación |
|---|---|
| `GET /api/inventario-fisico` | Lista paginada; acepta `pagina`, `limite` y `estado` (`En proceso` o `Finalizado`). |
| `GET /api/inventario-fisico/articulos` | Selector paginado por `q` (nombre/código/barras), sin costos ni acceso a edición del catálogo. |
| `POST /api/inventario-fisico` | Abre un conteo en proceso; no necesita cuerpo. Responsable desde la sesión. |
| `GET /api/inventario-fisico/:id` | Devuelve cabecera y `detalles`, con artículo, referencia, conteo, diferencia e indicador `tiene_diferencia`. |
| `PUT /api/inventario-fisico/:id/articulos/:idArticulo` | Guarda o corrige el conteo con `{ "stock_fisico": "8.000" }`. |
| `PATCH /api/inventario-fisico/:id/finalizar` | Cierra el conteo; no necesita cuerpo. Ya no admite correcciones. |

Una fila por artículo en cada inventario; puede contarse otra vez en inventarios posteriores. Al primer registro se captura el disponible en bodega (`stock_actual - stock_comprometido`); las correcciones conservan esa referencia. Diferencia = físico − sistema, calculada en PostgreSQL para conservar precisión: sistema 10 y físico 8 muestra −2; sistema 10 y físico 12 muestra +2. No es una comparación en vivo con futuros movimientos de stock. Se acepta cero y hasta tres decimales, sin cantidades negativas.

Cada modificación y su auditoría se guardan en una transacción. El bloqueo de la cabecera serializa conteos y cierre, y los totales cuentan artículos distintos. No hay eliminación ni reapertura. Utiliza las tablas existentes, sin ejecutar ni modificar `schema.sql`. La interfaz permite crear y abrir conteos, seleccionar artículos, guardar/corregir cantidades, consultar diferencias y finalizar. AJUSTE se registra por separado desde movimientos. Las comprobaciones históricas con tablas temporales no equivalen a un recorrido de navegador.

### Comprobación sin modificar datos

Desde `backend`:

```text
node --test tests/services.test.js tests/alpha.test.js tests/inventario-fisico.test.js
```

Las pruebas sustituyen el pool y sus conexiones: comprueban validaciones, normalización, rollback ante fallos, auditoría, campos protegidos, filtros y permisos definidos. Para las pruebas de login se necesita un `JWT_SECRET` de prueba en el entorno. No ejecutan SQL contra PostgreSQL; deben complementarse con pruebas de integración en una base aislada y recorrido del navegador. No ejecutar `schema.sql` para probar ni para actualizar una base con datos.

Para usar este cambio en una base ya creada, las tablas `cliente` y `proveedor` deben disponer de `id_comuna` en lugar de los textos `region` y `comuna`, conforme a `db/schema.sql`. Crear los catálogos y cargar `seed.sql` por sí solo no transforma las fichas existentes. No se ejecutó SQL ni se creó una migración automática; no ejecutar `schema.sql` sobre datos que deban conservarse porque elimina el esquema.

### Consulta individual para editar fichas

GET `/api/clientes/:id` y GET `/api/proveedores/:id` consultan una ficha con los mismos permisos del módulo. Los servicios exponen `obtener(id)`, que reutiliza la consulta de listado filtrando por identificador parametrizado: incluye nombres de ubicación, contactos y ficha bancaria cuando corresponda. Un identificador inválido devuelve 400 y uno inexistente devuelve 404. Las rutas de regiones y comunas se declaran antes de `/:id`. No requiere cambios del esquema ni de datos.

### Campos ampliados del artículo

`articulo` incorpora `bodega_sector` obligatorio, `descripcion` opcional (hasta 5000 caracteres en la API), `precio_lista` obligatorio en CLP enteros no negativos y `fecha_actualizacion_precio` automática. Código de barras, ubicación y categoría son obligatorios también en el esquema. El formulario y listado de `Articulos.jsx` incluyen estos datos. La fecha corresponde al precio de lista: se establece al crear y cambia al editar solo si cambia el valor numérico del precio. Stock y PMP permanecen protegidos y la operación se audita en su transacción.

`ultimo_costo_compra` se consulta, no se almacena: toma `costo_unitario` del último INGRESO con `id_detalle_documento` y saldo neto positivo, ordenando por fecha e identificador. Sin coincidencias se muestra «Sin compras registradas». Las compras se reconocen mediante `id_detalle_documento`; un ingreso parcialmente corregido sigue siendo elegible si conserva cantidad neta positiva. El disponible resta comprometido al total y USO_INTERNO gestiona ese compromiso.

Unidad de medida del artículo: selector de Unidad (UN), Metro (M), Metro cuadrado (M2), Metro cúbico (M3), Kilogramo (KG) y Litro (L). Se conserva la columna de texto existente y el backend rechaza otros valores. No se convierten cantidades ni se modifican registros existentes automáticamente.

Las cantidades de artículos UN deben ser enteras (se acepta 2.000 como 2, sin redondear fracciones). Stock mínimo y conteos lo validan en backend; en conteos se consulta la unidad del artículo bajo bloqueo. Los campos del frontend usan paso 1 para UN y 0.001 para las demás unidades, incluido el borrador de movimientos. El registro de movimientos también valida las unidades. No cambia el tipo NUMERIC ni se modifican datos existentes.

El formulario de EGRESO selecciona la obra por nombre y cliente, con búsqueda y paginación, manteniendo el ID interno. GET `/api/articulos/obras` permite esa consulta de lectura bajo los permisos de Administrador General y Bodega del módulo; devuelve solo ID, nombre y razón social, con filtros parametrizados. Incluye carga, lista vacía y reintento. La consulta del selector no registra movimientos.

GET `/api/articulos/:id`, protegido para Administrador General y Bodega, devuelve la ficha completa del artículo para su pantalla de edición mediante `obtener(id)` en el servicio de artículos. Valida identificador, parametriza la consulta y devuelve 404 cuando no existe. No modifica datos ni cambia el esquema.

### Documentos de proveedores

`src/modules/documentos-proveedor/routes.js` restringe consulta, registro, edición y PDF a Administrador General y Administración. `service.js` valida cabecera, proveedor, referencias y hasta 100 líneas y guarda documento, detalles y auditoría en una transacción. No existe estado documental ni flujo de borrador/confirmación.

Bajo `/api/documentos-proveedor`, GET `/articulos` selecciona artículos activos sin exponer PMP; GET `/:proveedor` lista documentos; GET `/:proveedor/:id` obtiene el detalle; POST `/:proveedor` registra y PUT `/:proveedor/:id` edita según bloqueos de recepción, pagos, NC y guías facturadas. Las rutas específicas de referencias y PDF preceden a los identificadores generales.

Cantidades, costos y descuentos conservan sus precisiones; los importes finales y descuentos se redondean al peso con BigInt. La API recalcula totales y aplica 19 % a documentos nuevos; NC copia la tasa de su factura. El precio de lista documental conserva una referencia histórica sin actualizar el catálogo. El margen estima venta neta frente a costo neto tras descuentos por producto, sin descuentos generales o pronto pago.

NC registra corrección global de monto, sin líneas ni efectos físicos. Facturas pueden agrupar guías sin duplicar recepción. Los totales se reconstruyen al consultar y no se almacenan como columnas derivadas.

### Registro de documentos y recepción física de compras (flujo vigente)

Registrar un documento no afecta stock, PMP ni precio de lista. Recepción física es una operación separada para Administrador General y Bodega, sin estado documental y excluyendo NC y facturas que agrupan guías.

`src/modules/recepciones-compra/routes.js` y `service.js` implementan GET `/api/recepciones-compra`, GET `/:id` y POST `/:id`. Listan cantidades recibidas y pendientes desde INGRESO vinculados a detalles, descontando correcciones parciales. `movimiento_cardex.id_detalle_documento` enlaza el ingreso con la línea comprada.

La confirmación bloquea documento y artículos en orden por ID, valida tipo, pertenencia de líneas, cantidad pendiente, actividad y unidad. No usa UUID ni reconoce reintentos: cada confirmación es una nueva recepción. El bloqueo documental serializa recepciones concurrentes y el de artículo protege stock/PMP entre documentos distintos.

Cada recepción genera INGRESO, actualiza stock y PMP, y registra auditoría en la misma transacción. Responsable es el usuario autenticado y fecha es la del registro efectivo. Costo neto unitario aplicado: los tres descuentos sucesivos del material, descuento general y pronto pago ya concedidos en el documento, sin IVA, redondeado a cuatro decimales. PMP nuevo = (stock anterior * PMP anterior + cantidad recibida * costo aplicado) / stock nuevo, a cuatro decimales. El precio de lista no se modifica. Los descuentos condicionados a un pago futuro no se determinan automáticamente en este flujo; los porcentajes registrados se consideran concedidos. Los totales documentales y costos unitarios tienen precisiones distintas, por lo que el detalle documental sigue siendo respaldo de los importes tributarios y no una reconstrucción por redondeo del costo unitario.

`tests/recepciones-compra.test.js` simula parcialidad, límites, costos, unidades y rollback de auditoría. También se verificó manualmente el SQL del flujo contra tablas temporales PostgreSQL con datos sintéticos, sin tocar las tablas reales. No equivale a una prueba de navegador ni a una prueba concurrente con múltiples conexiones.

La estructura requerida está en `db/schema.sql`; no ejecutarlo sobre una base con datos. Las facturas agrupadas remiten a sus guías, que conservan la recepción física original.

`src/scripts/crearUsuariosPrueba.js` carga cuatro cuentas ficticias para Administración, Bodega, Supervisor y Técnico, después del seed mínimo. Incluye datos fijos, RUT válidos y contraseñas bcrypt. Inserta en una transacción, verifica roles y omite conflictos de RUT/correo sin actualizar cuentas existentes. Se ejecuta manualmente y no modifica al administrador. Las credenciales de desarrollo están en README.md.

### Recepción desde un artículo

GET `/api/recepciones-compra/articulos/:id/pendientes` comparte la autorización de Administrador General y Bodega y consulta líneas del artículo activo en documentos de factura, boleta o guía, con cantidad pendiente mayor a cero. Busca por folio, proveedor o RUT y pagina los resultados. Devuelve el costo neto aplicado con descuentos, obtenido con la misma función de recepción. No añade columnas ni cambia el endpoint POST de confirmación: ambas entradas utilizan `recibir`, con los mismos bloqueos, validaciones y auditoría, sin UUID de recepción.

### Registro manual de movimientos

`src/modules/movimientos/routes.js` y `service.js` exponen POST `/api/movimientos/:idArticulo` para Administrador General y Bodega. Exigen tipo, cantidad no nula, justificación e `id_operacion` UUID v4; responsable desde sesión. No aceptan stock ni PMP impuestos por formulario.

INGRESO libre exige costo neto no negativo y pondera PMP con BigInt a cuatro decimales. MERMA descuenta disponible al PMP actual y puede asociarse a obra. AJUSTE conserva PMP, admite diferencias de ambos signos y no deja existencias por debajo del comprometido. UN exige cantidades enteras; otras unidades admiten tres decimales. Artículo, saldo, movimiento y auditoría se guardan juntos bajo bloqueo.

La confirmación usa bloqueo advisory por UUID y conserva solicitud canónica/resultado en auditoría. Un reintento igual devuelve el resultado original; otro dato o actor con el mismo UUID produce 409. Este mecanismo es independiente de recepción de compras, que no usa UUID.

### Siete tipos de movimiento y correcciones parciales (comportamiento vigente)

El servicio admite INGRESO, EGRESO, USO_INTERNO, MERMA, AJUSTE, DEVOLUCION_PROVEEDOR y REVERSA. El esquema utiliza `movimiento_cardex.id_movimiento_origen`, FK al mismo Cardex, para enlazar un EGRESO con una entrega USO_INTERNO o una DEVOLUCION_PROVEEDOR con su INGRESO. REVERSA conserva el enlace específico `id_movimiento_revertido`. No se añaden destino ni vehículos. El receptor se obtiene siempre de `recepcion_material`, sin duplicar un ID de técnico en el movimiento.

USO_INTERNO exige un técnico activo, crea recepción pendiente de firma y aumenta comprometido sin reducir total. Gamma genera el EGRESO con origen USO_INTERNO desde hojas: reduce total y comprometido y usa PMP actual. El EGRESO directo de Bodega exige obra, obtiene receptor de su técnico asignado y consume solo disponible; rechaza un origen USO_INTERNO enviado por formulario. Una devolución exige INGRESO original respaldado por documento de proveedor, puede ser parcial y usa su costo original; reduce cantidad y valor y recalcula PMP del saldo restante. Los precios comerciales no se modifican.

REVERSA recibe cantidad positiva y motivo; el servidor determina el signo y conserva el original. No admite revertir una REVERSA. Se permite corregir parcialmente varias veces sin superar lo que queda reversible. INGRESO resta las reversas previas y devoluciones netas; USO_INTERNO resta reversas y consumos netos. Revertir una asignación solo libera lo no consumido. Revertir un egreso desde asignación devuelve material al total y al comprometido del técnico. Revertir AJUSTE conserva PMP; las demás correcciones de cantidad valoran el efecto inverso al costo del original. Si la valoración restante resulta negativa, se rechaza para revisión, sin producir costos negativos. Cuando la cantidad queda en cero en una operación que recalcula PMP, se establece PMP cero.

El registro bloquea primero el documento del original, cuando existe, y luego el artículo, siguiendo el orden de recepción de compras. Bajo ese bloqueo calcula los límites sobre el historial del artículo, sin sobrescribirlo; se mantienen transacción, auditoría e idempotencia. Los movimientos y las reservas no pueden dejar stock negativo ni disponible negativo. La cantidad almacenada de REVERSA refleja el signo del efecto; en USO_INTERNO refleja la liberación de comprometido. La contabilidad de recibido por compra resta cantidades de reversas parciales en lugar de excluir todo ingreso que tenga una reversa. El último costo de compra conserva un ingreso parcialmente revertido mientras tenga cantidad neta positiva.

GET `/api/movimientos/receptores` entrega ID, nombre y rol de usuarios activos, con búsqueda y paginación; `tecnico=true` restringe al rol Técnico. GET `/api/movimientos/:idArticulo/referencias?tipo=...` entrega orígenes elegibles para DEVOLUCION_PROVEEDOR o REVERSA, cantidad restante y datos de receptor/proveedor, con paginación y búsqueda. Comparten permisos de Administrador General y Bodega. La consulta de referencias lee el historial del artículo y calcula saldos en memoria, una limitación de rendimiento a revisar si crece mucho el historial. Gamma enlaza sus egresos con estas asignaciones y comparte el cálculo de saldos.

Verificación: pruebas simuladas de los siete tipos y pruebas manuales sobre tablas temporales PostgreSQL para asignar, consumir, revertir cantidades parcialmente, devolver al proveedor, rechazar exceso y comprobar rollback. Otra comprobación temporal validó que recibir 6 y revertir 2 deja recibido 4, no cero. No se probaron navegador ni concurrencia con múltiples conexiones. No se ejecutó SQL sobre las tablas reales; la base instalada debe revisarse contra el esquema vigente antes de utilizar este flujo.

### Fecha de registro automática del documento

`documento_tributario.fecha_ingreso` es TIMESTAMPTZ NOT NULL DEFAULT now(): el backend no acepta ni actualiza esta fecha desde el formulario. Se muestra como Fecha de registro con hora, en zona America/Santiago. Emisión sigue como DATE editable antes del registro. Se eliminó `detalle_documento.fecha_ingreso` del esquema, consultas de guardado y formulario; la recepción física conserva la fecha del movimiento. La base instalada se actualizó con ALTER TABLE, sin recrearla. Los registros anteriores conservan su día convertido a medianoche de America/Santiago porque no tenían hora original.

### Documento de respaldo del Cardex sin duplicación

`movimiento_cardex` ya no declara `id_documento` en `db/schema.sql`. Un ingreso de compra conserva `id_detalle_documento`, desde el cual se obtiene `detalle_documento.id_documento`. Una devolución sigue `id_movimiento_origen`; una reversa sigue `id_movimiento_revertido`. El servicio recorre estas referencias hasta encontrar el detalle, también al revertir una devolución, con protección contra ciclos y referencias a otro artículo. Un ingreso libre puede no tener documento.

El historial utilizado por los selectores devuelve `id_documento_respaldo` como dato calculado; no es otra columna. La recepción de compras calcula lo recibido mediante el detalle y guarda el ingreso sin copiar el documento; no reconoce reintentos. Para registrar correcciones se mantiene el bloqueo del documento antes del artículo. La consulta de último costo de compra reconoce compras mediante `id_detalle_documento`.

Esta adaptación modifica el esquema y el backend, sin alterar la base instalada. Antes de eliminar la columna en una base con datos existentes, comprobar que sus vínculos puedan recuperarse desde el detalle o las referencias; no descartar vínculos antiguos que solo estén en esa columna. Verificación: 70 pruebas automatizadas correctas y siete comprobaciones con tablas temporales PostgreSQL para resolución directa, devolución, reversa, ausencia de documento, ciclos y aislamiento por artículo.


### Recepciones sin identificador de operación (comportamiento vigente)

Por decisión del usuario se retiró `movimiento_cardex.id_operacion_recepcion` y su restricción única del esquema. Recepción de compras ya no genera UUID, conserva confirmaciones en sessionStorage ni reconoce solicitudes repetidas. Cada confirmación se procesa como una recepción nueva. Se mantienen el bloqueo del documento y de los artículos, la validación del saldo pendiente, la transacción y la auditoría. El formulario deshabilita confirmar mientras envía y vuelve a consultar el documento después de un error; no reenvía automáticamente. Si una solicitud anterior se confirmó pero no llegó su respuesta, otra confirmación puede registrar otra recepción mientras exista cantidad pendiente: revisar el historial y corregir errores mediante REVERSA. Esta decisión solo afecta las recepciones de compra; otros movimientos conservan sus mecanismos existentes. La revisión documental no modifica la base instalada.


### Datos derivados al consultar (comportamiento vigente)

`documento_tributario` ya no almacena `subtotal`, `total_neto`, `iva` ni `total`: `documentos-proveedor/service.js` los calcula al obtener y listar documentos, usando las cantidades, costos, descuentos y `tasa_iva` guardados. Se mantienen la aritmética BigInt, el redondeo por línea y etapa y la validación de límites antes de guardar. El listado carga los detalles en su misma consulta, sin una consulta adicional por documento, y devuelve los totales con los nombres anteriores. La auditoría conserva el resultado calculado de la operación. Cambiar en el futuro las reglas de redondeo también afectaría la reconstrucción de documentos anteriores y debe evaluarse expresamente.

`detalle_inventario_fisico` conserva `stock_sistema` y `stock_fisico`, pero no `diferencia`. Las consultas y el retorno de guardado calculan esa diferencia; los resúmenes `total_contados` y `total_con_diferencia` se obtienen contando los detalles y tampoco se almacenan en `inventario_fisico`. Se conservan los bloqueos, el saldo de referencia del primer conteo y el cierre sin afectar existencias.

`material_utilizado` mantiene únicamente su identificador, hoja de servicio, egreso único e identificador offline. Artículo y cantidad se consultan desde ese egreso. Gamma valida obra, técnico, asignación firmada y saldo antes de registrar consumo.

La base instalada no se alteró: debe adaptarse al esquema simplificado antes de utilizar estas escrituras; las columnas antiguas obligatorias podrían impedir guardar conteos. No ejecutar schema.sql sobre datos que se deban conservar, porque elimina y recrea las tablas. Verificación: 69 pruebas automatizadas y comprobación del esquema completo en tablas temporales PostgreSQL, con creación, corrección y cierre de conteos y registro y listado de documentos. No se probaron navegador ni concurrencia real.


### Relación entre presupuesto y obra

`obra.id_presupuesto` es NOT NULL, UNIQUE y referencia `presupuesto.id_presupuesto`. Cada obra tiene un presupuesto y cada presupuesto puede tener cero o una obra. Se eliminaron `presupuesto.id_obra` y el ALTER TABLE de `fk_presupuesto_obra`, sin dependencias en el código actual. Beta exige presupuesto aprobado para crear obra y bloquea edición tras aprobación/rechazo; la FK por sí sola no valida estados. La base instalada no se alteró.


### Cliente de la obra y revisión de relaciones redundantes

Se retiró `obra.id_cliente`: el cliente se consulta mediante `obra.id_presupuesto → presupuesto.id_cliente`. `articulos/service.js`, en `listarObras`, aplica esos JOIN tanto al conteo paginado como a los registros del selector de obras. La API sigue devolviendo `cliente` como razón social, sin cambios de frontend. No había otras consultas de aplicación ni datos de seed dependientes de esa columna. La base instalada no se alteró.

Revisión del resto del esquema:

- Los documentos de clientes obtienen su cliente mediante `documento_tributario.id_obra → obra.id_presupuesto → presupuesto.id_cliente`; no guardan `id_cliente`. El modelo del MVP exige exactamente uno entre obra (documentos de clientes) y proveedor. La API de facturación y pagos sigue devolviendo el cliente calculado para las pantallas.
- `movimiento_cardex.id_articulo` también puede obtenerse de un detalle de compra, pero este detalle es opcional y los movimientos libres lo necesitan. `cantidad` representa la cantidad realmente movida y puede diferir de la comprada por recepciones parciales. Se conservan ambos.
- `detalle_documento.precio_lista` y `movimiento_cardex.precio_lista_vigente` son copias históricas, no sustitutos del precio actual del artículo.
- `hoja_de_servicio.id_usuario`, `obra.id_tecnico`, `movimiento_cardex.id_usuario` y `recepcion_material.id_usuario_receptor` identifican responsabilidades distintas; no se deducen necesariamente unos de otros.
- `item_checklist.id_tarea` define comprobaciones predeterminadas de una tarea. `respuesta_checklist` conserva la copia de cada hoja y su resultado; no depende de cambios posteriores del catalogo.
- `ciudad` no se deriva necesariamente del nombre de comuna: el catálogo actual contiene regiones y comunas, no ciudades. No se elimina.

No se eliminaron otros campos durante esta revisión. Los servicios de presupuestos, facturas de clientes y Gamma validan estas relaciones.


### Duplicados de documentos de proveedor

El servicio comprueba proveedor/tipo/folio y `db/schema.sql` declara el índice único parcial `uq_doc_proveedor_folio` para documentos con proveedor. Protege también solicitudes simultáneas; el mismo folio puede existir para otro proveedor o tipo. Comprobar la base instalada antes de asumir que dispone de este índice.

### Documentos sin estado documental (comportamiento vigente)

Se elimina `documento_tributario.estado_documento` del esquema y de los servicios y pantallas. `estado_pago` se calcula desde saldo, abonos y NC, sin columna almacenada. El listado permite Editar documento. Antes de cualquier recepción, se pueden editar cabecera y materiales. Después de un INGRESO asociado a sus detalles, solo se admiten cambios de folio, fechas de emisión/vencimiento y observaciones generales: quedan bloqueados tipo, referencia, descuentos generales, tasa de IVA y todos los datos de las líneas. El detalle de la API devuelve `tiene_recepciones`, calculado con EXISTS sobre Cardex; no es otra columna. Una reversa no borra la existencia histórica de la recepción, por lo que no desbloquea la compra.

El backend bloquea la cabecera FOR UPDATE antes de consultar sus recepciones, igual que el servicio de recepción. Valida los campos protegidos y no elimina ni reinserta detalles de documentos recibidos. Cambios de cabecera no requieren que los artículos sigan activos. Se audita la edición con EDITAR_DOCUMENTO, incluyendo valores anteriores y nuevos. El frontend refleja el bloqueo y conserva habilitados número, emisión, vencimiento y observaciones; el backend lo comprueba aunque se altere manualmente la solicitud. Recepción de compras ya no filtra ni exige estados documentales; sigue rechazando notas de crédito y cantidades superiores a lo pendiente.

No se alteró la base instalada. Verificación: pruebas de edición con y sin recepción, rechazo de cambios protegidos, y flujo real contra tablas temporales PostgreSQL de creación, edición, recepción y conservación de IDs y stock. Compilación del frontend y lint correctos con las tres advertencias anteriores en AuthContext y Auditoria. La aprobación/anulación documental no forma parte de este flujo.


### Vencimiento obligatorio para facturas

La fecha de vencimiento es obligatoria cuando `tipo_documento` es `factura`, tanto en creación como en edición. Se exige en el formulario, en el servicio y mediante `chk_vencimiento_factura` en schema.sql. Para guía de despacho es opcional; boletas y notas de crédito se guardan sin vencimiento. Toda fecha informada debe ser igual o posterior a emisión; no se impide registrar documentos vencidos. Pagos y alertas usan esta fecha. Puede editarse después de recibir porque no cambia cantidades/costos, conservando los demás bloqueos documentales.


### Egreso de Bodega y consumo de Gamma

El EGRESO de Bodega exige obra, cantidad y justificación; registra al usuario autenticado y el precio de lista vigente. No pide receptor: crea una recepción pendiente para el técnico asignado a la obra y no admite `id_movimiento_origen`. Se retiró del formulario el check de consumir asignaciones y se rechaza esa referencia también en el backend. El selector de referencias ya no ofrece EGRESO. El stock comprometido sigue protegido: el egreso directo solo consume disponible.

`id_recepcion` es obligatorio en USO_INTERNO y opcional en EGRESO mediante `chk_recepcion_material`; debe ser NULL en los demás tipos. Los nuevos egresos directos de Bodega crean una recepción para el técnico activo de la obra. Los egresos históricos sin recepción se conservan. Las reversas siguen el movimiento original y no copian su recepción.

Gamma registra el consumo de asignaciones USO_INTERNO desde las hojas de servicio: valida técnico, firma, obra y saldo, y reduce stock total y comprometido. Estos egresos no crean una segunda recepción. Los egresos directos solo se muestran para firmar su entrega; no aparecen como asignaciones consumibles.


### Desglose del comprobante de compra

`documentos-proveedor/service.js`, en `calcular`, devuelve además `descuento_productos`, `neto_productos`, `importe_descuento_general` e `importe_descuento_pronto_pago`. Se derivan de los mismos valores intermedios y redondeos BigInt del total neto; no son columnas adicionales. Se incluyen en detalle y listado y permiten imprimir un resumen coherente sin volver a calcular descuentos con flotantes en el navegador. Los permisos de consulta y la auditoría se conservan.


### Conteo exclusivo de existencias en bodega (comportamiento vigente)

Al guardar el primer conteo de un artículo, `inventario-fisico/service.js` obtiene con FOR SHARE la referencia `stock_actual - stock_comprometido`, calculada como NUMERIC por PostgreSQL. Se guarda en el campo existente `detalle_inventario_fisico.stock_sistema`, sin nuevas columnas. Al corregir se conserva esa primera referencia; la diferencia sigue siendo stock físico menos referencia. Ejemplo: total 10, asignado 3 y contado 7 implica diferencia cero. La pantalla distingue Esperado en bodega y Contado en bodega y muestra cantidades sin ceros decimales sobrantes.

Finalizar no genera AJUSTE, no escribe Cardex ni cambia stock o PMP. Solo verifica lo contado en bodega; no acredita las cantidades que siguen en poder de los técnicos. El conteo no corrige asignaciones en terreno; movimientos y Gamma gestionan sus saldos y consumos. Los conteos antiguos conservan sus referencias anteriores: no se convierten automáticamente, porque no se dispone de un desglose histórico de reservas para reinterpretarlos. La regla nueva se aplica al primer registro de cada artículo a partir de este cambio. No se modificaron datos reales ni la base instalada.

Verificación: 10 pruebas de inventario físico, compilación del frontend y flujo PostgreSQL con tablas temporales para total 10/comprometido 3, corrección conservando referencia, fracciones y cierre sin movimientos.


### Administrador General con acceso al flujo de artículos

El menú de Administrador General reemplaza la entrada directa de Categorías por Artículos. Desde el catálogo puede acceder a Categorías, crear y editar artículos, consultar movimientos y registrar los tipos habilitados para Bodega. Las rutas de artículos y recepción de compras del frontend admiten ADMIN y BODEGA, y los routers backend de artículos, movimientos y recepción aplican la misma autorización. La recepción se amplía para que funcione también el ingreso asociado a una compra desde el artículo. El resto de roles conserva sus permisos; Administración sigue sin acceso a artículos. El menú independiente Recepción de compras sigue visible para Bodega. No hay cambios de esquema ni datos.

Verificación: pruebas simuladas de los roles permitidos y rechazados en los tres routers, compilación del frontend y lint con las tres advertencias previas. No se comprobó el flujo en navegador.


### Módulo de alertas

`src/modules/alertas/routes.js` expone GET `/api/alertas/:tipo`, con autenticación y roles Administrador General, Administración, Bodega y Supervisor. El servicio comprueba además el permiso por tipo: Bodega consulta stock; Supervisor obras por cerrar; Administración y Administrador General alertas financieras, stock y presupuestos pendientes; Administrador General también obras.

`listar(tipo, rol, filtros)` devuelve `{ registros, total, pagina, limite }` en páginas de cinco filas. Consulta en vivo stock activo con disponible menor o igual al mínimo; facturas de proveedores/clientes con saldo positivo por vencer entre hoy y siete días o vencidas; presupuestos pendientes; obras con todas las unidades contratadas completadas. Los vencimientos usan America/Santiago y los saldos descuentan abonos/NC. Tipos y ordenación usan opciones cerradas y valores parametrizados. No escribe datos ni refresca vistas del resumen.

`tests/alertas.test.js` contiene comprobaciones simuladas de permisos, validaciones, paginación y filtros. Las comprobaciones históricas con tablas temporales para límites/saldos no garantizan navegador ni concurrencia real.

## Utilidades compartidas de documentos

`src/utils/importesDocumento.js` calcula los importes con descuentos sucesivos y redondeos exactos. Documentos de proveedor y pagos reutilizan este cálculo. `src/utils/decimales.js` convierte entre decimales validados y enteros escalados; `src/utils/validaciones.js` comparte las comprobaciones de fechas y UUID v4.

El resumen comprueba en SQL el límite combinado de 10.000 filas de materiales, stock crítico y vencimientos antes de construir el JSON de exportación. Si se excede, responde 413 sin generar el archivo. Las exportaciones admitidas conservan todas sus filas y la consulta mantiene una sola instantánea.

## Resumen materializado

`src/modules/resumen/service.js` consulta seis vistas definidas en `db/schema.sql`: `mv_resumen_movimientos` (mes, artículo, tipo original/efectivo, cantidades y compras), `mv_resumen_documentos` (saldos con descuentos, IVA y abonos), `mv_resumen_stock` (disponibilidad crítica), `mv_resumen_presupuestos` (mes y estado), `mv_resumen_obras` (estado y mes de cierre) y `mv_resumen_control` (fecha del conjunto, incluso vacío).

`GET /api/resumen` y las exportaciones leen esas vistas sin refrescarlas. El filtro de vencimientos usa el día de la instantánea guardada; no mezcla saldos antiguos con un día nuevo. Se mantiene el límite de 10.000 filas antes de construir el JSON de exportación.

`POST /api/resumen/actualizar` exige los mismos roles que la consulta. Un bloqueo de sesión PostgreSQL evita refrescos simultáneos entre instancias; se toma antes de la transacción `REPEATABLE READ` para comprobar el plazo con una instantánea posterior al refresco anterior. El backend comprueba cinco minutos con el reloj de PostgreSQL. Cada vista tiene un índice único para `REFRESH MATERIALIZED VIEW CONCURRENTLY`: todas se publican con un único commit, con tiempo máximo de 60 segundos por sentencia. El fallo revierte el conjunto. La conexión se libera siempre y se descarta si falla la liberación del bloqueo. No es una modificación de datos de negocio y no crea auditorías de movimientos o pagos.

`src/scripts/crearVistasResumen.js` extrae exclusivamente el bloque delimitado `BEGIN VISTAS RESUMEN` / `END VISTAS RESUMEN` del schema e instala vistas e índices en una transacción, con el mismo bloqueo global del refresco. No ejecuta su `DROP SCHEMA`. Es una instalación idempotente, no una migración de definiciones existentes. Si encuentra una instalación parcial o vistas sin poblar, refresca las seis en esa transacción antes de confirmar. Si el conjunto completo ya está poblado, lo conserva. Las consultas devuelven 503 con una indicación de instalación si faltan vistas; no vuelven silenciosamente al cálculo completo.

## Cierre de obras y egresos en estados terminales

`modules/obras/service.js` permite `En proceso → Finalizada` mediante `cambiarEstado`. `comprobarCierre` utiliza las hojas de servicio y los materiales utilizados ya registrados: técnico asignado, horas positivas, consumos vinculados a egresos de la misma obra y cantidades/costos válidos. Se descuentan las reversas y se rechazan respaldos inconsistentes o NaN. Un costo cero sigue siendo válido; no se inventan tarifas ni valoración monetaria de horas. Si la obra declara `sin_materiales`, no puede tener egresos netos positivos. Se guarda `fecha_cierre` del servidor con estado y auditoría en una transacción.

El control solo conoce lo persistido. Gamma registra hojas y consumos por API, pero no detecta material sin sincronizar. La operación offline CIERRE guarda firma y envío a revisión, conserva la obra En proceso y no la finaliza: Supervisor o Administrador General finaliza desde ERP. En una obra con materiales se exige consumo respaldado; las entregas de Bodega por sí solas no acreditan uso en terreno. Los cambios de estado comprueban que la obra no esté facturada antes de aplicar la transición.

`modules/movimientos/service.js` toma `FOR SHARE` sobre la obra y rechaza nuevos EGRESO cuando está Cancelada o Finalizada, antes de guardar stock, movimiento o auditoría. El cierre/cancelación toma `FOR UPDATE`, de modo que el egreso espera y comprueba el estado confirmado. Las reversas y mermas conservan sus reglas actuales. Gamma bloquea y valida la obra dentro de su transacción antes de guardar hojas, consumo y egreso.


### Facturas asociadas a guias y boletas con precio bruto

`documentos-proveedor/service.js` registra facturas directas o con `guias: [id_documento, ...]`. `GET /api/documentos-proveedor/:proveedor/guias-disponibles` ofrece guias sin factura, con busqueda y paginacion. La seleccion definitiva se valida bajo bloqueo; los vinculos guardados en `documento_tributario.id_factura` son permanentes y los datos monetarios de esas guias quedan protegidos. La factura agrupada no admite recepcion propia.

`id_factura` es una FK autorreferencial opcional: una fila de tipo guía apunta al `id_documento` de otra fila de la misma tabla, de tipo factura. Se deja en NULL al registrar la guía y se asigna cuando se registra la factura que la agrupa. Una factura puede reunir varias guías y cada guía pertenecer como máximo a una factura. El CHECK impide apuntar a la propia fila y limita el vínculo a guías de proveedor; el backend valida el tipo y proveedor de la factura referenciada. No requiere tabla intermedia ni genera otro ingreso de stock.

Las boletas reciben `detalles[].costo_bruto` en pesos enteros. `utils/importesDocumento.js` convierte al costo neto con cuatro decimales para inventario, recupera el bruto para descuentos y desglosa IVA incluido. Su pago completo y ambas auditorias se guardan en la misma transaccion. Factura, boleta y guia utilizan IVA fijo del 19 % en nuevas escrituras; las notas de credito aplican una rebaja global al saldo, sin movimientos fisicos.

`utils/pagos.js` comparte la consulta de guias originales y el calculo SQL de saldos para coincidir con los totales JavaScript, incluyendo los redondeos originales de cada guia. La vista materializada `mv_resumen_documentos` usa el mismo criterio. La base instalada requiere adaptar la tabla y la vista; no se ejecuto el schema ni una migracion.


### Nota de credito: correccion global de monto

La NC registra folio, emision, motivo obligatorio, factura original y `monto_neto_correccion`. No tiene vencimiento ni lineas de materiales. La columna NUMERIC(14,0) guarda pesos enteros, obligatorios y positivos solo para NC mediante `chk_monto_nota_credito`; en otros documentos permanece NULL. IVA 19 % y total se calculan, sin columnas derivadas. Los totales de presupuestos y los montos de pagos también se almacenan como NUMERIC(14,0); los costos unitarios y el PMP conservan cuatro decimales. El backend rechaza fracciones en montos finales.

El selector de referencias ofrece facturas del mismo proveedor con saldo positivo, por folio, fecha y saldo. El servidor bloquea la factura antes de validar y registrar: `saldo = total factura - pagos - total notas de credito`. La rebaja con IVA no puede superar ese saldo. Documento y auditoria se guardan en la misma transaccion; no se escribe en Cardex. Una NC registrada no admite edicion. Las facturas con NC conservan sus importes y detalles; solo permiten cambios de metadata si no existen otros bloqueos.

Los pagos posteriores, listados y alertas usan el saldo reducido. El resumen conserva su actualizacion manual mediante vista materializada. Comprobante y PDF de NC muestran neto, IVA, total y folio de factura sin tabla de materiales. Devoluciones fisicas, anulaciones y saldos a favor de facturas ya pagadas quedan fuera de este alcance.


### Tareas y presupuestos detallados

- `src/modules/tareas-servicio/routes.js`: consulta para Administración, Administrador General y Supervisor; datos comerciales para Administración/Administrador General y checklist para Supervisor/Administrador General; URL `/api/tareas-servicio`.
- `src/modules/tareas-servicio/service.js`: lista, filtra, crea, edita e inactiva tareas por categoria con precio neto sugerido entero; auditoria atomica.
- `src/modules/presupuestos/service.js`: presupuestos con categoria y lineas obligatorias, conserva descripciones/precios acordados y bloquea edicion tras aprobar/rechazar. El total se calcula desde las tareas tanto en Oficina como en Gamma.
- `src/utils/importesPresupuesto.js`: calculo con BigInt, redondeo por linea a pesos y luego IVA19; controla el limite de `presupuesto.monto_total`.
- `src/modules/obras/service.js`: obtiene la categoria del presupuesto aprobado; no se guarda una categoria independiente en la obra. Todos los presupuestos requieren categoria y tareas.

Schema: `tarea_servicio`, `detalle_presupuesto` y `presupuesto.id_categoria_servicio` obligatorio. No modifica checklists ni agrega tipos de movimiento. El contrato completo se encuentra en `BETA.md`.

Checklist por tarea: `modules/tareas-servicio/service.js` consulta y mantiene item_checklist con la tarea y su auditoria en una misma transaccion. `modules/gamma/service.js` valida la tarea contratada, crea o continua la hoja de cada unidad contratada, conserva copias de comprobaciones y calcula egresos incrementales. `modules/obras/service.js` deriva la obra desde detalle_presupuesto al comprobar las hojas y bloquea el cierre si falta completar alguna unidad contratada. El catalogo predeterminado de ejemplo se encuentra en el bloque ITEMS CHECKLIST de db/seed.sql. Se retiro plantilla_checklist del modelo.

La obligatoriedad de `presupuesto.id_categoria_servicio` y `registro_auditoria.id_usuario` se exige también mediante NOT NULL en PostgreSQL. Las firmas pendientes, referencias condicionales de documentos/Cardex y observaciones opcionales conservan NULL según su flujo.

La descarga de Gamma incluye las recepciones del técnico con tipo de movimiento y nombre de obra para egresos directos. La firma se sincroniza por FIRMA_RECEPCION, con control de propietario, auditoría sin trazos e idempotencia. Confirmar recepción no genera movimientos ni cambia stock.

Los documentos de proveedores y clientes validan el folio con `folioValido` en `utils/validaciones.js`: entre 1 y 10 dígitos, positivo y sin ceros iniciales. Se conserva como VARCHAR(30); la regla de formato se aplica en la aplicación, sin CHECK adicional ni conversión de folios existentes. La unicidad de proveedor, tipo y folio se conserva.

Hojas por unidad: `hoja_de_servicio.numero_unidad` identifica cada unidad de una línea de presupuesto. UNIQUE(id_detalle_presupuesto,numero_unidad) impide duplicados; el backend valida unidad entre 1 y cantidad. La obra se bloquea al guardar para serializar avances concurrentes. Un registro offline antiguo sin unidad solo se aplica automáticamente a cantidad 1 y conserva su normalización para reintentos; los de varias unidades se rechazan sin repartir ni borrar datos. El resumen del ERP muestra unidades sin iniciar; cierre y alerta requieren todas completadas.

`src/utils/estadoTareasObra.js` comparte la condición SQL de unidades pendientes entre obras, cierre y alertas, sin consultas adicionales.
## Informe operativo de bodega

`modules/articulos/service.js`, mediante `obtenerInformeBodega`, consulta existencias actuales y movimientos en una única sentencia SQL. Las rutas `GET /api/articulos/informe-bodega` y `/api/articulos/informe-bodega/pdf` comparten los permisos de artículos: Administrador General y Bodega. Reciben `desde`, `hasta` y búsqueda opcional `q`; el período admite hasta 30 días inclusivos, con calendario America/Santiago.

Las existencias solo incluyen artículos activos, ordenados por criticidad. Los movimientos incluyen también inactivos, agrupados por artículo y tipo efectivo; las reversas del período corrigen el tipo original, incluso si el original es anterior al período. AJUSTE conserva su signo. No se suman cantidades de artículos o unidades diferentes ni se presenta USO_INTERNO como consumo.

El límite combinado es 200 filas de existencias y grupos de movimientos. Se comprueba antes de construir el JSON; superar el límite responde 413 y pide acotar filtros, sin truncar resultados ni iniciar Puppeteer. La plantilla `htmlBodega` reutiliza la generación PDF existente. No crea vistas ni modifica stock. La descarga hace una nueva lectura y puede diferir de una consulta anterior. Excel queda fuera de esta entrega.

En tareas-servicio, POST y PUT de datos comerciales corresponden a Administración y Administrador General. PUT `/:id/checklist` corresponde a Supervisor y Administrador General, acepta solo `items` y conserva los datos comerciales bajo el mismo bloqueo y transacción de auditoría. Administración no puede reemplazar el checklist desde la ruta comercial. Las categorías se mantienen por Administración y Administrador General; Supervisor conserva consulta.

`modules/entregas-tecnicos/routes.js` y `service.js` consultan recepciones de materiales para Bodega y Administrador General. GET `/api/entregas-tecnicos` filtra por texto y estado; GET `/:id` muestra la entrega original; GET `/:id/firma` recupera su firma con `Cache-Control: no-store`. No registran movimientos ni modifican stock.

Una obra declarada `sin_materiales` rechaza nuevos egresos directos y consumos Gamma. La edición no permite activar esa declaración mientras haya egresos netos de reversas. Las verificaciones comparten el bloqueo de la obra con los movimientos y sincronizaciones; desmarcar la declaración permite nuevos materiales.

Las facturas de cliente redondean el neto unitario de materiales al peso antes de multiplicar por la cantidad. Sus respuestas agrupan materiales por articulo, unidad y precio de lista historico, sumando cantidades y subtotales de cada egreso. Los movimientos de obra y Cardex permanecen separados. Alertas replica el mismo redondeo en SQL.

`pagos-documento/routes.js` expone GET `/api/pagos-documento/por-pagar` antes de `/:id`, para Administracion y Administrador General. El servicio lista solo facturas de proveedores con saldo positivo, reconstruido con abonos, NC y guias agrupadas; filtra por proveedor/folio y estado, y ordena por vencimiento de Santiago. No registra pagos al consultar.


El Resumen lee exclusivamente las seis vistas materializadas. `mv_resumen_documentos` guarda facturas de proveedores y facturas/NC de clientes, saldos y abonos agrupados por mes; `mv_resumen_obras` separa estado, mes de cierre y existencia de factura. Consultar no reconstruye finanzas ni consulta tablas operativas. Actualizar refresca las seis vistas en una transaccion, con el bloqueo y espera de cinco minutos existentes. Para bases instaladas ejecutar `db/actualizar_vistas_resumen.sql`: reemplaza solo documentos y obras y refresca el conjunto, sin funciones SQL ni tablas nuevas. `schema.sql` conserva sus definiciones para instalaciones nuevas; no ejecutarlo sobre datos existentes.

`resumen/service.js` consolida venta neta, NC netas asociadas, costo de materiales y resultado comercial parcial de facturas emitidas en el mes. Las NC se incluyen hasta el ultimo refresco aunque sean de otro mes; los pagos no modifican ese resultado. GET `/api/resumen/obras/:id` devuelve resultado y cobranza desde las vistas, solo para Administracion y Administrador General. La ficha GET `/api/obras/:id` permite lectura a Administracion, pero listar tecnicos, editar y cambiar estado siguen restringidos a Administrador General y Supervisor. PDF/Excel incluyen el resultado mensual y el detalle por obra.

Las rutas GET `/api/articulos/excel`, `/api/articulos/:id/cardex/excel`, `/api/pagos-documento/por-pagar/excel` y `/api/facturas-cliente/excel` reutilizan los filtros y permisos de sus listados. El modo exportar ignora la pagina, verifica el total antes de cargar y limita a 10.000 filas (una adicional detecta cambios durante la consulta). Cardex filtra desde/hasta en calendario Santiago con fin exclusivo del dia siguiente. Facturas de clientes permite estado todos/pendientes/vencidas/pagadas (sin deuda). `exportaciones/service.js` construye XLSX con tablas, filtros, cantidades/importes numericos, fechas calendario y codigos/folios textuales. Resumen sigue leyendo vistas materializadas; su Excel contiene resultado por obra, cuentas por cobrar/pagar completas, movimientos agrupados, stock critico e indicadores. No requiere cambios SQL ni nuevas dependencias.
