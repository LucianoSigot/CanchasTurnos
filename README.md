# microapp-canchas (CanchasPro) — Reservas de canchas (pádel, fútbol 5, tenis)

Hecha desde cero (no deriva de BarberiaPro). Estética pádel: azul de cancha, amarillo pelota, líneas blancas, Barlow Condensed.

- **Jugadores** (`/:slug`): grilla por cancha y día (14 días), precio de cada turno, extras de alquiler (paletas, pelotas) y **seña con Mercado Pago**. Si no paga en 15 min, el turno se libera. Ticket con link para ver/cancelar (`/reserva/:token`).
- **Club** (`/admin`): grilla del día (reservas de mostrador, sumar bebidas, cobrar saldo, ausentes), **turnos fijos** semanales (se agendan 8 semanas y se renuevan), **caja por cancha** + extras, configuración (horarios, duración 60/90/120, % seña, cancelación, tarifas por franja/día/cancha, productos, Access Token de MP cifrado).
- **SuperAdmin**: alta de clubes (con 2 canchas, tarifas y productos de arranque), planes por cantidad de canchas, suspensión.
- Seguridad: cada pago se verifica contra la API de MP con el token del club (nunca se confía en la URL ni en el webhook), idempotente, monto mínimo, aislamiento entre clubes, rate limits, validación con zod, cookie httpOnly.
- Puertos: backend **3040**, frontend **5200**, MP simulado **3098**.

## Arrancar (desarrollo)
```bash
cd backend && npm install && node seed_demo.js
node tests/mp-mock.mjs &      # Mercado Pago simulado (solo pruebas)
npm start
cd ../frontend && npm install && npx vite
```
- Demos: `/demo-padel` (seña con MP simulado) y `/demo-futbol` (sin seña) · dueño `demo-padel@canchas.local` / `demo1234`
- SuperAdmin: `admin@canchas.local` / `Admin-2026!`

**Producción:** borrar `MP_API_BASE` del `.env` (usa la API real), `NODE_ENV=production`, HTTPS, y `PUBLIC_URL` pública para que llegue el webhook. Guardar `APP_KEY` aparte.

## Pruebas
- `cd backend && npm test` → 12 tests (precios, seña + pago, fraude, vencimiento, cancelación, fijos, caja, aislamiento, plan).
- E2E visible: `cd frontend && SLOW=500 python3 tests/e2e_canchas.py` (12 pasos con pago en MP simulado y celular).
