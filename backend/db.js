// Base de datos Postgres con la misma interfaz que tenía la versión SQLite: run / get / all / tx / listo.
//  - Producción (Vercel + Neon): DATABASE_URL=postgres://...  → driver "pg" con pool.
//  - Desarrollo y tests (sin DATABASE_URL): PGlite = Postgres real embebido en Node, guardado en una carpeta
//    (PGLITE_DIR, o "<DB_PATH>-pg" en los tests, o backend/pgdata). Ojo: una sola app a la vez por carpeta.
// El código sigue escribiendo SQL con "?"; acá se traduce a $1, $2… y los INSERT devuelven lastID como antes.
const path = require('path');

// --- "?" → $1, $2…  (sin tocar lo que está entre comillas simples)
function traducir(sql) {
  let n = 0, dentro = false, out = '';
  for (const ch of sql) {
    if (ch === "'") dentro = !dentro;
    out += ch === '?' && !dentro ? `$${++n}` : ch;
  }
  return out;
}
// los INSERT devuelven el id generado (equivale a lastID de SQLite)
const conReturning = (sql) => /^\s*INSERT\b/i.test(sql) && !/\bRETURNING\b/i.test(sql) ? `${sql} RETURNING id` : sql;

// errores de clave única con el mismo texto que SQLite, porque el resto del código los reconoce así
// (ej.: "UNIQUE constraint failed: complejos.slug" / "UNIQUE constraint failed: reservas.cancha_id, …")
function normalizarError(e) {
  if (e && e.code === '23505') {
    const cols = (/Key \(([^)]+)\)/.exec(e.detail || '') || [])[1] || '';
    e.message = `UNIQUE constraint failed: ${cols.split(',').map(c => `${e.table}.${c.trim()}`).join(', ')} (${e.message})`;
  }
  return e;
}

// --- motor: pg (DATABASE_URL) o PGlite (local)
let motor; // { query(sql, params) → { rows, rowCount }, multi(sql), transaccion(fn) }
async function crearMotor() {
  if (process.env.DATABASE_URL) {
    const pg = require('pg');
    pg.types.setTypeParser(20, (v) => Number(v));     // COUNT / SUM(enteros) vienen como bigint → número
    pg.types.setTypeParser(1700, (v) => Number(v));   // numeric → número
    const local = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL_MAX || 3),
      ssl: local ? false : { rejectUnauthorized: false }, idleTimeoutMillis: 10000 });
    const q = (c) => async (sql, p) => { const r = await c.query(sql, p); return { rows: r.rows, rowCount: r.rowCount } };
    return {
      query: q(pool), multi: (sql) => pool.query(sql),
      async transaccion(fn) {
        const c = await pool.connect();
        try { await c.query('BEGIN'); const r = await fn(q(c)); await c.query('COMMIT'); return r }
        catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e }
        finally { c.release() }
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || (process.env.DB_PATH ? `${process.env.DB_PATH}-pg` : path.resolve(__dirname, 'pgdata'));
  const lite = new PGlite(dir);
  const q = (c) => async (sql, p) => { const r = await c.query(sql, p); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length } };
  return { query: q(lite), multi: (sql) => lite.exec(sql), transaccion: (fn) => lite.transaction((t) => fn(q(t))) };
}

// --- API usada por el resto del backend
const ejecutar = (query) => async (sql, p = []) => {
  try {
    const r = await query(conReturning(traducir(sql)), p);
    return { rows: r.rows, lastID: /^\s*INSERT\b/i.test(sql) ? r.rows[r.rows.length - 1]?.id : undefined, changes: r.rowCount };
  } catch (e) { throw normalizarError(e) }
};
const conAPI = (query) => {
  const ej = ejecutar(query);
  return {
    run: async (sql, p) => { const r = await ej(sql, p); return { lastID: r.lastID, changes: r.changes } },
    get: async (sql, p) => (await ej(sql, p)).rows[0],
    all: async (sql, p) => (await ej(sql, p)).rows,
  };
};

const ESQUEMA = `
BEGIN;
SELECT pg_advisory_xact_lock(7342001); -- si arrancan dos instancias a la vez, una espera a la otra
-- complejo = cliente del SaaS (tenant)
CREATE TABLE IF NOT EXISTS complejos (
  id SERIAL PRIMARY KEY, nombre TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, direccion TEXT, whatsapp TEXT,
  apertura INTEGER DEFAULT 480, cierre INTEGER DEFAULT 1440, duracion INTEGER DEFAULT 90,      -- minutos desde 00:00
  sena_pct INTEGER DEFAULT 30, cancelacion_horas INTEGER DEFAULT 12, precio_base DOUBLE PRECISION DEFAULT 20000,
  mp_token TEXT,                                                                               -- cifrado (cripto.js)
  plan TEXT DEFAULT 'club', activo INTEGER DEFAULT 1, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS usuarios (
  id SERIAL PRIMARY KEY, complejo_id INTEGER NOT NULL REFERENCES complejos(id) ON DELETE CASCADE, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, rol TEXT NOT NULL CHECK (rol IN ('SUPERADMIN', 'OWNER')));
CREATE TABLE IF NOT EXISTS canchas (
  id SERIAL PRIMARY KEY, complejo_id INTEGER NOT NULL REFERENCES complejos(id) ON DELETE CASCADE, nombre TEXT NOT NULL,
  deporte TEXT NOT NULL CHECK (deporte IN ('padel', 'futbol5', 'tenis')), techada INTEGER DEFAULT 0, activa INTEGER DEFAULT 1, orden INTEGER DEFAULT 0);
-- precio por franja horaria: dias = semana (lun-vie) | finde (sáb-dom); cancha_id NULL = todas las canchas
CREATE TABLE IF NOT EXISTS tarifas (
  id SERIAL PRIMARY KEY, complejo_id INTEGER NOT NULL REFERENCES complejos(id) ON DELETE CASCADE,
  cancha_id INTEGER REFERENCES canchas(id) ON DELETE CASCADE, dias TEXT NOT NULL CHECK (dias IN ('semana', 'finde')),
  desde INTEGER NOT NULL, hasta INTEGER NOT NULL, precio DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS fijos (
  id SERIAL PRIMARY KEY, complejo_id INTEGER NOT NULL REFERENCES complejos(id) ON DELETE CASCADE,
  cancha_id INTEGER NOT NULL REFERENCES canchas(id) ON DELETE CASCADE, dia_semana INTEGER NOT NULL, hora INTEGER NOT NULL,
  nombre TEXT NOT NULL, telefono TEXT, desde TEXT NOT NULL, activo INTEGER DEFAULT 1, created_at TIMESTAMPTZ DEFAULT now());
-- estado: pendiente_pago (seña en proceso, vence) | confirmada | jugada | ausente | cancelada
CREATE TABLE IF NOT EXISTS reservas (
  id SERIAL PRIMARY KEY, complejo_id INTEGER NOT NULL REFERENCES complejos(id) ON DELETE CASCADE,
  cancha_id INTEGER NOT NULL REFERENCES canchas(id) ON DELETE CASCADE, fecha TEXT NOT NULL, hora INTEGER NOT NULL, duracion INTEGER NOT NULL,
  nombre TEXT NOT NULL, telefono TEXT, precio DOUBLE PRECISION NOT NULL, sena DOUBLE PRECISION DEFAULT 0, cobrado DOUBLE PRECISION DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'confirmada', origen TEXT DEFAULT 'online', fijo_id INTEGER, token TEXT UNIQUE,
  expira_at TEXT, mp_payment_id TEXT UNIQUE, requiere_devolucion INTEGER DEFAULT 0, nota TEXT, created_at TIMESTAMPTZ DEFAULT now());
-- imposible reservar dos veces la misma cancha en el mismo horario (a nivel base)
CREATE UNIQUE INDEX IF NOT EXISTS ux_reserva_slot ON reservas(cancha_id, fecha, hora) WHERE estado != 'cancelada';
CREATE INDEX IF NOT EXISTS ix_reservas_fecha ON reservas(complejo_id, fecha);
-- índices para claves foráneas (sin ellos, los DELETE/UPDATE del padre recorren la tabla hija)
CREATE INDEX IF NOT EXISTS ix_canchas_complejo ON canchas(complejo_id);
CREATE INDEX IF NOT EXISTS ix_fijos_complejo ON fijos(complejo_id);
CREATE INDEX IF NOT EXISTS ix_fijos_cancha ON fijos(cancha_id);
CREATE INDEX IF NOT EXISTS ix_productos_complejo ON productos(complejo_id);
CREATE INDEX IF NOT EXISTS ix_tarifas_complejo ON tarifas(complejo_id);
CREATE INDEX IF NOT EXISTS ix_tarifas_cancha ON tarifas(cancha_id);
CREATE INDEX IF NOT EXISTS ix_usuarios_complejo ON usuarios(complejo_id);
CREATE INDEX IF NOT EXISTS ix_ventas_complejo ON ventas(complejo_id);
CREATE INDEX IF NOT EXISTS ix_ventas_reserva ON ventas(reserva_id);
-- devolución automática de la seña por Mercado Pago
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS mp_refund_id TEXT;
-- pausa de un turno fijo: no se agenda entre pausa_desde y pausa_hasta (inclusive); vencida la pausa vuelve sola
ALTER TABLE fijos ADD COLUMN IF NOT EXISTS pausa_desde TEXT;
ALTER TABLE fijos ADD COLUMN IF NOT EXISTS pausa_hasta TEXT;
-- fechas de suscripción del club (SuperAdmin): YYYY-MM-DD, pueden estar vacías
ALTER TABLE complejos ADD COLUMN IF NOT EXISTS suscripcion_desde TEXT;
ALTER TABLE complejos ADD COLUMN IF NOT EXISTS suscripcion_vence TEXT;
CREATE TABLE IF NOT EXISTS productos (
  id SERIAL PRIMARY KEY, complejo_id INTEGER NOT NULL REFERENCES complejos(id) ON DELETE CASCADE, nombre TEXT NOT NULL,
  precio DOUBLE PRECISION NOT NULL, tipo TEXT NOT NULL CHECK (tipo IN ('bebida', 'alquiler', 'otro')), activo INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS ventas (
  id SERIAL PRIMARY KEY, complejo_id INTEGER NOT NULL REFERENCES complejos(id) ON DELETE CASCADE,
  reserva_id INTEGER REFERENCES reservas(id) ON DELETE CASCADE, producto_id INTEGER, descripcion TEXT NOT NULL,
  cantidad INTEGER NOT NULL, precio_unit DOUBLE PRECISION NOT NULL, pagado INTEGER DEFAULT 1, incluido INTEGER DEFAULT 0,
  fecha TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
INSERT INTO complejos (nombre, slug) SELECT 'SaaS Admin', 'saas-admin' WHERE NOT EXISTS (SELECT 1 FROM complejos);
COMMIT;`;

const listo = (async () => { motor = await crearMotor(); await motor.multi(ESQUEMA) })();
listo.catch(e => console.error('[DB] no se pudo iniciar la base:', e.message)); // las consultas fallan con el mismo error

// todas las consultas esperan a que el esquema esté listo (en Vercel la primera request puede llegar antes)
const base = { run: null, get: null, all: null };
for (const k of Object.keys(base)) base[k] = async (sql, p) => { await listo; return conAPI(motor.query)[k](sql, p) };
const tx = async (fn) => { await listo; return motor.transaccion((query) => fn(conAPI(query))) };

module.exports = { run: base.run, get: base.get, all: base.all, tx, listo };
