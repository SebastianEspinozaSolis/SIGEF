## Estructura del repositorio

```text
sigef/
  backend/     API (Express)
  frontend/    Interfaz (React y Vite)
  db/          schema.sql y seed.sql
  README.md
```

## Requisitos

- Node.js 24 LTS (incluye npm).
- PostgreSQL.
- Git.
- En Windows, si `psql` no funciona, se puede utilizar su ruta. En PowerShell, por ejemplo: `& "C:\Program Files\PostgreSQL\17\bin\psql.exe"`.

## Versiones

| Tecnología | Versión |
| --- | --- |
| Node.js | 24.21.0 |
| PostgreSQL (cliente psql local) | 17.5 |
| Express | 5.3.0 |
| React | 19.3.1 |
| Vite | 8.3.4 |

Las versiones de las dependencias corresponden a los archivos `package-lock.json`. React, Vite y Express se instalan con `npm install`; no requieren instalación por separado.

## Instalación

### Clonar repositorio

```powershell
git clone <URL_DEL_REPOSITORIO>
```

### Crear base de datos

Se recomienda crear un usuario para la base de datos.

Entrar a psql como administrador:

```powershell
psql -U postgres -h localhost
```

```sql
CREATE USER sigef_user WITH PASSWORD 'TU_CLAVE';
CREATE DATABASE sigef OWNER sigef_user;
\q
```

Cargar las tablas y los datos iniciales desde la carpeta `db`:

```powershell
psql -U sigef_user -d sigef -h localhost -f schema.sql
psql -U sigef_user -d sigef -h localhost -f seed.sql
```

`schema.sql` borra las tablas y las recrea, por lo que elimina todos los datos existentes.

Si Windows indica que **`psql` no se reconoce**, normalmente su carpeta no está agregada al `PATH`. Puedes utilizar la ruta completa del programa. Desde la carpeta `db`, por ejemplo:

```powershell
# PowerShell: lleva & antes de la ruta entre comillas.
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U sigef_user -d sigef -h localhost -f schema.sql
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U sigef_user -d sigef -h localhost -f seed.sql
```

En CMD se usan los mismos comandos, pero **sin el `&` inicial**. Ajusta `17` si PostgreSQL está instalado en otra versión o ubicación. Si el mensaje es de contraseña o conexión, la ruta no lo resuelve: comprueba las credenciales y que el servicio PostgreSQL esté iniciado.

### Configurar y levantar el backend

Dentro de `backend`:

```powershell
npm install
```

Copiar `.env.example` a `.env` y completar sus valores:

```dotenv
PORT=3000
DATABASE_URL=postgresql://sigef_user:TU_CLAVE@localhost:5432/sigef
JWT_SECRET=<texto largo y aleatorio>
CORS_ORIGINS=http://localhost:5173
```

Para generar un `JWT_SECRET`:

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Crear el administrador inicial, una vez por base de datos:

```powershell
node src/scripts/crearAdmin.js admin@fyag.cl
```

El script solicita la contraseña y su confirmación sin mostrarlas. Exige al menos ocho caracteres, una letra y un número. Si la cuenta ya existe, no la sobrescribe.

Los demás usuarios se crean desde el sistema, ingresando como Administrador General.

Levantar el servidor:

```powershell
npm run dev
```

Debe imprimir `Servidor en http://localhost:3000`. Se puede comprobar en `http://localhost:3000/api/health`, que debe responder `{"estado":"ok","roles":5}` después de cargar el seed.

### Levantar el frontend

Desde otra consola, entrar a `frontend`:

```powershell
npm install
```

El archivo `.env.development` ya configura la conexión al backend:

```dotenv
VITE_API_URL=http://localhost:3000
```

Iniciar la interfaz:

```powershell
npm run dev
```

Abrir `http://localhost:5173`.

## Cómo ejecutar después de instalar

Mantener dos consolas abiertas:

| Carpeta | Comando | Dirección |
| --- | --- | --- |
| `backend` | `npm run dev` | `http://localhost:3000` |
| `frontend` | `npm run dev` | `http://localhost:5173` |

### Iniciar sesión

- **ERP (administración, bodega y supervisión):** `http://localhost:5173/login`.
- **Portal del técnico:** `http://localhost:5173/terreno/login`.
