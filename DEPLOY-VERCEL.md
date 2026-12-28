# Publicar CanchasPro en Vercel + Supabase (Postgres)

La página y el backend van en **un solo proyecto de Vercel** (mismo dominio). La base es **Postgres en Supabase**.
Las tareas diarias (liberar señas vencidas y generar turnos fijos) las corre **Vercel Cron** una vez por día (06:00 hora argentina).

## 1. Base de datos en Supabase
1. En tu proyecto de Supabase: **Project Settings → Database → Connection string**, modo **Transaction pooler** (puerto `6543`).
   Esa es tu `DATABASE_URL`. Vercel necesita IPv4, así que no uses la conexión directa.
2. Reemplazá `[YOUR-PASSWORD]` por la contraseña de la base (si no la tenés, *Reset database password*).
3. El esquema lo crea el propio backend al arrancar (`backend/db.js`). No hay que correr SQL a mano.

**Seguridad:** las tablas quedan en `public`, así que Supabase las expone por la Data API. El backend ya deja RLS activo y sin privilegios para `anon`/`authenticated`. No des acceso a esos roles sin antes escribir políticas de RLS. Nunca pongas la `service_role` key en el frontend.

## 2. Primer deploy en Vercel
Desde esta carpeta (`microapp-canchas`, donde está `vercel.json`):
```bash
npx vercel          # te pide iniciar sesión y crear el proyecto (aceptá los valores por defecto)
```
Vercel lee `vercel.json`: instala, compila la página y publica el backend en `/api`.

## 3. Variables de entorno
En Vercel → tu proyecto → **Settings → Environment Variables**, cargá las de `backend/.env.ejemplo-produccion`:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | la de Supabase (Transaction pooler, puerto 6543) |
| `NODE_ENV` | `production` |
| `PUBLIC_URL`, `FRONTEND_URL`, `FRONTEND_ORIGINS` | `https://tu-proyecto.vercel.app` (después, tu dominio) |
| `JWT_SECRET` | `openssl rand -hex 48` |
| `APP_KEY` | `openssl rand -base64 32` — **guardala**: cifra los tokens de Mercado Pago de los clubes |
| `CRON_SECRET` | `openssl rand -hex 24` |
| `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` | tus datos reales (clave larga, nueva) |

Además, el frontend necesita sus variables de build (no están en el repo, porque `frontend/.env` está ignorado). Cargá las de `frontend/.env` en Vercel: `VITE_API_URL` (vacía), `VITE_SOPORTE_WA`, `VITE_LEGAL_NOMBRE`, `VITE_LEGAL_CUIT`, `VITE_LEGAL_EMAIL`, `VITE_LEGAL_CIUDAD`, `VITE_MP_LINK_BASICO`, `VITE_MP_LINK_CLUB` y `VITE_MP_LINK_GRANDE`.

**No cargues `MP_API_BASE`**: es solo para el Mercado Pago simulado de las pruebas.

Después publicá en producción:
```bash
npx vercel --prod
```

## 4. Crear tu superadmin y las demos en Supabase (una sola vez, desde tu compu)
Creá `backend/.env.produccion` (está ignorado: no se sube) con:
```
DATABASE_URL=...la de Supabase...
APP_KEY=...LA MISMA que cargaste en Vercel...
JWT_SECRET=...la misma que en Vercel...
SUPERADMIN_EMAIL=...
SUPERADMIN_PASSWORD=...
```
y corré:
```bash
cd backend && ENV_FILE=.env.produccion node seed_demo.js
```
Crea tu superadmin y las demos `/demo-padel` y `/demo-futbol` (en producción la demo de pádel va **sin seña online**,
porque su token de Mercado Pago es de mentira). Las demos tienen el usuario `demo-...@canchas.local` / `demo1234`.
El seed tarda varios minutos contra Supabase: es normal.

## 5. Dominio propio
Vercel → **Settings → Domains** → agregá `tudominio.com` y cargá en tu proveedor de dominio los registros DNS que te indica.
Después cambiá `PUBLIC_URL`, `FRONTEND_URL` y `FRONTEND_ORIGINS` a `https://tudominio.com` y volvé a correr `npx vercel --prod`.

## 6. Probar
1. Entrá a la página: tienen que verse la landing y la demo.
2. Logueate con tu superadmin (`/login`) y creá un club de prueba.
3. Cargale tu Access Token **real** de Mercado Pago, hacé una reserva con seña chica, cancelala y verificá que vuelva la plata.

## Desarrollo local (sin Supabase)
Sin `DATABASE_URL`, el backend usa **PGlite** (Postgres embebido) en `backend/pgdata`:
```bash
cd backend && node seed_demo.js && node server.js     # :3040   (primero el seed, después el server: no al mismo tiempo)
cd frontend && npx vite --port 5200
```
Tests: `cd backend && npm test` (Postgres en memoria) · E2E: `cd frontend && python3 tests/e2e_canchas.py`.

## A tener en cuenta
- **Plan de Vercel**: el plan gratis (Hobby) es para uso **no comercial**. Cuando cobres a clientes reales corresponde el plan **Pro** (USD 20/mes por persona).
- **Backups**: revisá en Supabase qué backups incluye tu plan antes de cobrar a clientes reales. Para restaurar a un punto anterior hace falta un plan con backups automáticos o un backup propio.
- El límite de intentos de login es por instancia de Vercel (más flojo que en un servidor único).
