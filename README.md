# 🚀 BaaS Lite Platform

[![CI](https://github.com/juliopdev/UTP-herramientas_de_desarrollo/actions/workflows/ci.yml/badge.svg)](https://github.com/juliopdev/UTP-herramientas_de_desarrollo/actions/workflows/ci.yml)

> **Proyecto Universitario:** Herramientas de Desarrollo — 8vo Ciclo  
> **Avance 4 (final):** contenedor Docker desplegado en la nube con base de datos PostgreSQL y CI/CD completo.

---

## 📖 Descripción del Proyecto

**BaaS Lite** es una plataforma Backend-as-a-Service (BaaS) multi-tenant. El superadmin registra organizaciones (tenants); cada una guarda sus datos en **colecciones de documentos JSON**, tiene usuarios con roles y una **API key** propia para leer y escribir sus datos desde cualquier aplicación. El consumo (almacenamiento y llamadas a la API) se mide y se resume en reportes.

---

## 🌐 Proyecto Publicado

| | |
| :--- | :--- |
| **URL pública** | 👉 **<https://baas-lite.onrender.com>** (panel y API en el mismo servicio) |
| **Health check** | <https://baas-lite.onrender.com/api/health> |
| **Versión** | `v4.0.0` — Avance 4 (release etiquetado en GitHub) |
| **Contenedor** | Docker (`Dockerfile`) en Render, plan Free, región Virginia |
| **Base de datos** | PostgreSQL en Neon (AWS US East 1) |
| **Publicación** | Automática desde `main`: Render despliega solo cuando el CI (`build-test` y `docker`) está en verde |
| **Imagen** | `ghcr.io/juliopdev/utp-herramientas_de_desarrollo:latest` (se publica en cada merge a `main`) |
| **URL anterior** | <https://bass-lite.netlify.app> redirige (301) a Render |

> El plan Free de Render suspende el servicio tras 15 minutos sin tráfico: la primera visita puede tardar cerca de un minuto en despertar. Los datos no se pierden porque viven en Neon, fuera del contenedor.

---

## 🏗️ Arquitectura

```
Navegador ──► Render (contenedor Docker: Node 22 + Express)
                ├── Páginas SSR (EJS): /login, /, /tenants, /tenants/:id, /collections/:id
                └── API REST: /api/*  (sesión del superadmin o x-api-key del tenant)
                          │
                          ▼
               PostgreSQL en Neon (DATABASE_URL, Drizzle ORM)

GitHub ──push/PR──► Actions CI: build-test (Node 22 y 24) + docker (build, run, /api/health)
   └── merge a main con checks en verde ──► Render despliega · GHCR publica la imagen
```

- **SSR en un solo contenedor**: las páginas y la API comparten proceso, URL y servicios (`src/modules/*/*.service.js`), así las reglas de negocio están en un solo lugar.
- **Base de datos**: con `DATABASE_URL` se usa PostgreSQL (Neon). Sin ella, **PGlite** (Postgres embebido) guarda los datos en `PGLITE_DIR`; las pruebas usan PGlite en memoria. Mismo esquema y mismo SQL en ambos.
- **Seguridad**: login del superadmin con cookie firmada (HMAC, `HttpOnly`, `Secure`), API key por organización (solo se guarda su hash SHA-256) y errores sin detalles internos.

---

## 🛠️ Stack Tecnológico

- **Entorno de ejecución:** Node.js 22+ (ES Modules)
- **Framework web:** Express · **Vistas:** EJS (SSR) · **Estilos:** TailwindCSS
- **Base de datos:** PostgreSQL (Neon) con `pg`; PGlite en local y en pruebas
- **ORM:** Drizzle ORM
- **Contenedor:** Docker (`node:22-slim`, usuario sin privilegios, `HEALTHCHECK`)
- **CI/CD:** GitHub Actions + Render (`render.yaml`, *Auto-Deploy after CI checks pass*) + GHCR
- **Pruebas:** `node --test` (36 pruebas de integración)

---

## 👥 Equipo

| Integrante | Módulo |
| :--- | :--- |
| **Julio Pariona** (Owner) | Panel superadmin, métricas, integración, CI/CD y despliegue |
| **Christian Muñoa** | Organizaciones (tenants) |
| **Cristhian Palomino** | Colecciones y registros dinámicos |
| **David Torre** | Usuarios y roles |
| **Geanpier Meza** | Reportes de consumo |

---

## ⚡ Ejecución Local (Node.js)

Requiere **Node.js 22 o superior**. No hace falta instalar PostgreSQL: sin `DATABASE_URL` se usa PGlite.

```bash
git clone https://github.com/juliopdev/UTP-herramientas_de_desarrollo.git
cd UTP-herramientas_de_desarrollo
npm ci
cp .env.example .env      # opcional: completa ADMIN_PASSWORD, SESSION_SECRET o DATABASE_URL
npm start                 # http://localhost:3000

# Verificación (la misma que ejecuta el CI)
npm run build
npm test
```

En desarrollo, si `ADMIN_PASSWORD` no está definida, la contraseña del panel es `admin` (el servidor lo avisa en el log). La primera vez la base se siembra con `data/initialData.json`.

---

## 🐳 Ejecución con Docker

```bash
# Construir la imagen
docker build -t baas-lite .
docker images baas-lite

# Opción 1: PGlite dentro del contenedor (los datos se conservan en el volumen baas-data)
docker run -d --name baas-lite -p 3000:3000 -v baas-data:/app/data/pglite baas-lite

# Opción 2: la misma base de la nube (Neon), con las variables en un archivo .env
docker run -d --name baas-lite -p 3000:3000 --env-file .env baas-lite

docker ps            # el estado pasa a "healthy" cuando /api/health responde 200
docker logs baas-lite
```

---

## 🔐 Variables de Entorno

| Variable | Obligatoria en producción | Descripción |
| :--- | :--- | :--- |
| `NODE_ENV` | Sí (`production`) | En `production` el servidor no arranca si falta alguna variable obligatoria |
| `PORT` | No (Render la define) | Puerto HTTP, 3000 por defecto |
| `DATABASE_URL` | Sí | Cadena de conexión de Neon: `postgresql://usuario:clave@host/base?sslmode=require` |
| `PGLITE_DIR` | No | Carpeta de PGlite cuando no hay `DATABASE_URL` (por defecto `./data/pglite`) |
| `ADMIN_PASSWORD` | Sí | Contraseña del panel del superadmin |
| `SESSION_SECRET` | Sí (32 caracteres o más) | Clave para firmar la cookie de sesión (Render la genera) |

Los valores reales nunca se suben al repositorio: `.env` está en `.gitignore` y `.env.example` solo lista los nombres.

---

## 🔑 Uso de la API por una organización

Cada organización recibe su **API key** al crearla (o al regenerarla en su página). Se muestra una sola vez.

```bash
API=https://baas-lite.onrender.com
KEY=bl_xxxxxxxxxxxxxxxx

# Listar las colecciones de la organización
curl -H "x-api-key: $KEY" $API/api/data/collections

# Crear una colección y registrar un documento JSON
curl -X POST -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{"name": "productos"}' $API/api/data/collections
curl -X POST -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{"data": {"sku": "A1", "precio": 10}}' $API/api/data/collections/<ID>/records
```

La API key **solo** da acceso a `/api/data` de su propia organización: otra organización o la API de administración responden 403, y una organización suspendida también recibe 403. Cada petición suma una llamada a su consumo.

---

## 🔗 Endpoints

| Método | Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| GET | `/api/health` | Público | Estado, motor de base, latencia y métricas |
| GET / POST | `/login` · POST `/logout` | Público | Inicio y cierre de sesión del superadmin |
| GET | `/`, `/tenants`, `/tenants/:id`, `/collections/:id` | Sesión | Páginas del panel |
| GET / POST | `/api/tenants` | Sesión | Listar / crear organización (devuelve la API key) |
| GET | `/api/tenants/:id` | Sesión | Detalle de una organización |
| PATCH | `/api/tenants/:id/status` | Sesión | Suspender / reactivar |
| POST | `/api/tenants/:id/api-key` | Sesión | Regenerar la API key |
| GET / POST | `/api/users` | Sesión | Listar (`?tenantId=`) / crear usuario |
| PATCH | `/api/users/:id/role` | Sesión | Cambiar rol (`admin`, `editor`, `viewer`) |
| GET / POST | `/api/data/collections` | Sesión o API key | Listar (`?tenantId=`) / crear colección |
| DELETE | `/api/data/collections/:id` | Sesión o API key | Eliminar colección y sus registros |
| GET / POST | `/api/data/collections/:id/records` | Sesión o API key | Listar / crear registro (`{"data": {...}}`) |
| DELETE | `/api/data/collections/:id/records/:recordId` | Sesión o API key | Eliminar registro |
| GET | `/api/reports` | Sesión | Listar reportes (`?tenantId=`) |
| POST | `/api/reports/generate` | Sesión | Generar reporte con el consumo medido |
| GET | `/api/reports/summary/:tenantId` | Sesión | Consumo actual y resumen de reportes |
| GET | `/api/reports/export/:tenantId` | Sesión | Exportar reportes en JSON |

Las respuestas de error son JSON `{ "success": false, "error": "…" }` con el código adecuado: 400 (dato inválido), 401 (sin credenciales), 403 (sin permiso o suspendida), 404 (no existe), 409 (duplicado o límite alcanzado).

---

## ☁️ Despliegue en Render + Neon

1. **Base de datos**: proyecto en [Neon](https://neon.tech) (región AWS US East 1). Su cadena de conexión es `DATABASE_URL`.
2. **Servicio**: en Render, *New → Blueprint* con este repositorio. `render.yaml` define un servicio web con runtime **Docker** (usa el `Dockerfile`), plan Free en Virginia, health check en `/api/health` y `autoDeployTrigger: checksPass`.
3. **Variables de entorno** (en el panel de Render, nunca en el repositorio): `DATABASE_URL` y `ADMIN_PASSWORD`; `SESSION_SECRET` la genera Render y `NODE_ENV=production` viene en `render.yaml`.
4. Cada merge a `main` dispara el CI; cuando `build-test` y `docker` terminan en verde, Render construye la imagen y la despliega. El log muestra `Conectado a PostgreSQL en <host de Neon>`.

---

## 🆕 Novedades del Avance 4 (`v4.0.0`)

**Docker, nube y CI/CD**
- `Dockerfile` (`node:22-slim`, `npm ci --omit=dev`, usuario `node`, `HEALTHCHECK`), `.dockerignore` y `.env.example`.
- Job `docker` en el CI: construye la imagen, la ejecuta y espera `/api/health` 200; en `main` publica la imagen en GHCR.
- Despliegue en **Render** desde el `Dockerfile` con **Auto-Deploy después de que el CI pasa**; base **PostgreSQL en Neon**.

**Funcionalidad que el proyecto prometía y ahora cumple**
- Persistencia real en PostgreSQL (antes, SQLite en el `/tmp` efímero de Netlify).
- Autenticación del superadmin y API key por organización con aislamiento entre organizaciones.
- La suspensión de una organización bloquea sus escrituras y su API key.
- El consumo se mide (almacenamiento real y llamadas a la API) en lugar de escribirse a mano.
- Páginas SSR para gestionar organizaciones, usuarios, colecciones, registros y reportes desde la web.

**Issues resueltos**

| Issue | Tipo | Resumen | PR |
| :--- | :--- | :--- | :--- |
| #49 | Mejora | Persistencia en PostgreSQL (Neon) con PGlite en local | #55 |
| #50 | Mejora | Dockerfile y job `docker` en el CI | #56 |
| #51 | Mejora | Login del superadmin y API keys por organización | #57 |
| #52 | Mejora | Despliegue en Render + Neon; Netlify redirige | #58, #59 |
| #53 | Bug | La API aceptaba datos inválidos y la suspensión no tenía efecto | #60 |
| #29 | Mejora | Límite `maxTenants` y validación del plan | #60 |
| #30 | Bug | Resumen de consumo de un tenant inexistente respondía 200 | #60 |
| #37 | Bug | `POST /api/users` aceptaba roles no permitidos | #60 |
| #40 | Bug | Se podían insertar registros en colecciones inexistentes | #60 |
| #54 | Mejora | Páginas SSR de organizaciones, detalle y colecciones | #61 |

---

## 🆕 Novedades del Avance 3 (`v3.0.0`)

**Seguimiento de incidentes (GitHub Issues)**
- Pestaña Issues activada, con plantillas de formulario para **Reporte de error** y **Solicitud de mejora** (`.github/ISSUE_TEMPLATE/`).
- Etiquetas de tipo (`bug`, `enhancement`) y de prioridad (`P1-crítica`, `P2-alta`, `P3-media`, `P4-baja`); cada issue tiene un responsable y un comentario que justifica su prioridad.
- Cada corrección se hace en una rama `fix/issue-n` o `feat/issue-n` y su PR cierra el issue con `Closes #n`.

**Integración continua (GitHub Actions)**
- Workflow `.github/workflows/ci.yml`: en cada push y en cada PR hacia `main` ejecuta `npm install`, `npm run build` y `npm test` con Node 22 y 24.
- La regla «Proteger main» exige un PR con una aprobación y los dos checks del CI en verde antes de unir.

**Formularios de registro en el panel**: el panel superadmin ya no es solo de lectura; cada módulo tiene su formulario (tenants, usuarios, colecciones y reportes) que envía a la API y muestra el error si lo hay.

**Issues resueltos**

| Issue | Tipo / prioridad | Resumen | PR |
| :--- | :--- | :--- | :--- |
| #21 | Mejora · P2 | CI con build y pruebas en GitHub Actions | #22 |
| #23 | Bug · P3 | `/api/health` mostraba la versión `1.0.0` en vez de la de `package.json` | #24 |
| #25 | Mejora · P3 | Sección de formularios en el panel | #26 |
| #27 | Bug · P2 | `POST /api/reports/generate` inventaba `storageMb` y `apiCalls` | #31 |
| #28 | Bug · P3 | `POST /api/tenants` aceptaba subdominios con espacios o símbolos | #32 |
| #33 | Bug · P2 | `PATCH /api/users/:id/role` respondía 200 con un usuario inexistente | #41 |
| #38 | Bug · P1 | `GET /api/data/collections/:id/records` no estaba publicada (404) | #42 |
| #34 | Mejora · P3 | Formulario de tenants | #35 |
| #36 | Mejora · P3 | Formulario de reportes | #39 |
| #45 | Mejora · P3 | Formulario de usuarios | #43 |
| #46 | Mejora · P3 | Formulario de colecciones | #47 |

---

## 🆕 Novedades del Avance 2 (`v2.2.0`)

**Flujo de trabajo y entrega**
- Todo cambio de los integrantes llega a `main` mediante Pull Request, revisado y fusionado por el Owner.
- Tablero de seguimiento «Mesa» con tareas y reuniones por responsable, y grupo de WhatsApp como canal de comunicación.
- Despliegue continuo en Netlify conectado al repositorio: se publica únicamente desde la rama `main`.
- Primera release etiquetada: `v2.2.0`.

**Funcionalidades incorporadas por módulo**

| Módulo | Responsable | Novedades |
| :--- | :--- | :--- |
| Owner / Dashboard | Julio Pariona | Métricas del sistema (`/api/health`: uptime, colecciones, tamaño de BD) y badge de modo superadmin en el navbar. |
| Tenants | Christian Muñoa | Suspensión/reactivación de tenants, listado ordenado por fecha y selector de organización en el navbar. |
| Datos | Cristhian Palomino | Inserción de registros en colecciones, controlador de consulta por colección y eliminación de colecciones. |
| Usuarios | David Torre | Actualización de rol, filtro por tenant y validación de email único por organización. |
| Reportes | Geanpier Meza | Resumen de consumo por tenant, exportación de reportes en JSON y reporte semilla `rep-002`. |

**Conflictos de merge resueltos** (conservando el código de ambas partes): `src/routes.js`, `src/config.js` y `views/partials/navbar.ejs`.
