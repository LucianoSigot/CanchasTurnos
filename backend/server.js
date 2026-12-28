// ENV_FILE permite usar otro archivo (ej.: ENV_FILE=.env.produccion node seed_demo.js para cargar la base de Neon)
require('dotenv').config({ path: process.env.ENV_FILE || '.env' });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const { z } = require('zod');
const db = require('./db');
const L = require('./logica');
const mp = require('./mp');
const { cifrarTexto, descifrarTexto } = require('./cripto');

// ------------------------------------------------------------------ configuración
const PORT = process.env.PORT || 3040;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) { console.error('CRITICAL: JWT_SECRET falta o es corto (32+ caracteres)'); process.exit(1) }
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5200').replace(/\/$/, '');
const ORIGINS = (process.env.FRONTEND_ORIGINS || 'http://localhost:5200').split(',').map(s => s.trim()).filter(Boolean);
const PROD = process.env.NODE_ENV === 'production';
const DIAS_ANTICIPACION = 14;
const MINUTOS_SENA = 15;                       // tiempo para pagar la seña antes de liberar el turno
const SEMANAS_FIJOS = 8;                       // los turnos fijos se generan con esta anticipación
const PLANES = { basico: { canchas: 2, nombre: 'Básico' }, club: { canchas: 5, nombre: 'Club' }, grande: { canchas: Infinity, nombre: 'Complejo' } };
const DEPORTES = ['padel', 'futbol5', 'tenis'];

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
if (!PROD && process.env.NODE_ENV !== 'test') app.use((req, res, next) => { console.log(`${new Date().toISOString()} ${req.method} ${req.path}`); next() });
app.use(helmet());
app.use(cors({ origin: ORIGINS, credentials: true }));
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());

const limite = (max, min, msg) => rateLimit({ windowMs: min * 60000, max, standardHeaders: true, legacyHeaders: false, message: { error: msg } });
const loginLimiter = limite(10, 15, 'Demasiados intentos. Probá en 15 minutos.');
const reservaLimiter = limite(Number(process.env.RESERVAS_POR_HORA || 20), 60, 'Alcanzaste el límite de reservas por hora.');
app.use(['/api/complejo', '/api/reserva'], limite(150, 1, 'Demasiadas consultas, esperá un momento.'));

// ------------------------------------------------------------------ utilidades
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status } }
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const parse = (schema, data) => { const r = schema.safeParse(data); if (!r.success) throw new HttpError(400, r.error.issues.map(i => `${i.path.join('.') || 'dato'}: ${i.message}`).join('; ')); return r.data };
const limpio = (v) => v.replace(/<[^>]*>?/g, '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
const texto = (min, max) => z.string().transform(limpio).pipe(z.string().min(min).max(max));
const id = z.coerce.number().int().positive();
const fecha = z.string().refine(L.fechaValida, 'Fecha inválida');
const fechaONull = z.union([fecha, z.literal('').transform(() => null), z.null()]).optional(); // vacío = sin fecha
const hora = z.union([z.number().int(), z.string().regex(/^\d{1,2}:\d{2}$/).transform(L.aMin)]).pipe(z.number().int().min(0).max(1440));
const nombrePersona = texto(2, 60).refine(v => /^[\p{L} .'-]+$/u.test(v), 'Solo letras');
const telefono = z.string().regex(/^[0-9+ ]{8,20}$/, 'Teléfono inválido').transform(v => v.replace(/\s+/g, ''));
const nuevoToken = () => crypto.randomBytes(18).toString('base64url');

// libera turnos cuya seña no se pagó a tiempo
const liberarVencidas = () => db.run(`UPDATE reservas SET estado = 'cancelada', nota = 'Seña no pagada a tiempo' WHERE estado = 'pendiente_pago' AND expira_at < ?`, [new Date().toISOString()]);

// ------------------------------------------------------------------ autenticación
const auth = h(async (req, res, next) => {
  let d; try { d = jwt.verify(req.cookies.sesion || '', JWT_SECRET) } catch { throw new HttpError(401, 'Iniciá sesión') }
  const u = await db.get('SELECT u.id, u.email, u.rol, u.complejo_id, c.activo FROM usuarios u JOIN complejos c ON c.id = u.complejo_id WHERE u.id = ?', [d.id]);
  if (!u) { res.clearCookie('sesion'); throw new HttpError(401, 'Sesión inválida') }
  if (!u.activo && u.rol !== 'SUPERADMIN') { res.clearCookie('sesion'); throw new HttpError(403, 'El complejo está suspendido. Contactá a soporte.') }
  req.user = u; next();
});
const soloDueno = (req, res, next) => req.user.rol === 'OWNER' ? next() : next(new HttpError(403, 'Solo el dueño del complejo'));
const soloSuper = (req, res, next) => req.user.rol === 'SUPERADMIN' ? next() : next(new HttpError(403, 'No autorizado'));

app.post('/api/login', loginLimiter, h(async (req, res) => {
  const { email, password } = parse(z.object({ email: z.string().trim().toLowerCase().max(120), password: z.string().max(200) }), req.body || {});
  const u = await db.get('SELECT u.*, c.activo FROM usuarios u JOIN complejos c ON c.id = u.complejo_id WHERE u.email = ?', [email]);
  const ok = await bcrypt.compare(password, u ? u.password_hash : '$2a$10$CwTycUXWue0Thq9StjUM0uJ8.cJ3yZ3QkKQnZl8gZ8Q9rVQ8m3b2K');
  if (!u || !ok) throw new HttpError(401, 'Email o contraseña incorrectos');
  if (!u.activo && u.rol !== 'SUPERADMIN') throw new HttpError(403, 'El complejo está suspendido. Contactá a soporte.');
  res.cookie('sesion', jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: '12h' }), { httpOnly: true, secure: PROD, sameSite: 'strict', maxAge: 12 * 3600000 });
  res.json({ rol: u.rol });
}));
app.post('/api/logout', (req, res) => { res.clearCookie('sesion'); res.json({ ok: true }) });
app.get('/api/yo', auth, (req, res) => res.json({ email: req.user.email, rol: req.user.rol }));

// ------------------------------------------------------------------ público (jugadores)
async function complejoPorSlug(slug) {
  const c = await db.get('SELECT * FROM complejos WHERE slug = ? AND activo = 1 AND slug != ?', [String(slug).toLowerCase().slice(0, 60), 'saas-admin']);
  if (!c) throw new HttpError(404, 'Complejo no encontrado');
  return c;
}
const datosTarifas = (cid) => db.all('SELECT cancha_id, dias, desde, hasta, precio FROM tarifas WHERE complejo_id = ?', [cid]);

app.get('/api/complejo/:slug', h(async (req, res) => {
  const c = await complejoPorSlug(req.params.slug);
  const canchas = await db.all('SELECT id, nombre, deporte, techada FROM canchas WHERE complejo_id = ? AND activa = 1 ORDER BY orden, id', [c.id]);
  const extras = await db.all("SELECT id, nombre, precio FROM productos WHERE complejo_id = ? AND activo = 1 AND tipo = 'alquiler' ORDER BY nombre", [c.id]);
  res.json({ nombre: c.nombre, slug: c.slug, direccion: c.direccion, whatsapp: c.whatsapp, duracion: c.duracion, sena_pct: c.sena_pct,
    cancelacion_horas: c.cancelacion_horas, pago_online: !!c.mp_token && c.sena_pct > 0, dias: DIAS_ANTICIPACION, hoy: L.ahoraArg().fecha, canchas, extras });
}));

async function grillaDia(c, f) {
  await liberarVencidas();
  const canchas = await db.all('SELECT id, nombre, deporte, techada FROM canchas WHERE complejo_id = ? AND activa = 1 ORDER BY orden, id', [c.id]);
  const tarifas = await datosTarifas(c.id);
  const ocupadas = await db.all(`SELECT cancha_id, hora FROM reservas WHERE complejo_id = ? AND fecha = ? AND estado != 'cancelada'`, [c.id, f]);
  const oc = new Set(ocupadas.map(o => `${o.cancha_id}:${o.hora}`));
  return canchas.map(k => ({ ...k, turnos: L.slots(c).map(m => ({ hora: L.hhmm(m), min: m, precio: L.precio(tarifas, c, k.id, f, m), libre: !oc.has(`${k.id}:${m}`) && !L.yaPaso(f, m), pasado: L.yaPaso(f, m) })) }));
}
app.get('/api/complejo/:slug/disponibilidad', h(async (req, res) => {
  const c = await complejoPorSlug(req.params.slug);
  const { fecha: f } = parse(z.object({ fecha }), req.query);
  const hoy = L.ahoraArg().fecha;
  if (f < hoy || f > L.sumarDias(hoy, DIAS_ANTICIPACION)) return res.json({ fecha: f, canchas: [] });
  res.json({ fecha: f, canchas: await grillaDia(c, f) });
}));

const reservaSchema = z.object({ cancha_id: id, fecha, hora, nombre: nombrePersona, telefono,
  extras: z.array(z.object({ producto_id: id, cantidad: z.coerce.number().int().min(1).max(8) })).max(5).default([]) });

app.post('/api/complejo/:slug/reservar', reservaLimiter, h(async (req, res) => {
  const c = await complejoPorSlug(req.params.slug);
  const d = parse(reservaSchema, req.body || {});
  const hoy = L.ahoraArg().fecha;
  if (L.yaPaso(d.fecha, d.hora)) throw new HttpError(400, 'Ese horario ya pasó');
  if (d.fecha > L.sumarDias(hoy, DIAS_ANTICIPACION)) throw new HttpError(400, `Se reserva hasta ${DIAS_ANTICIPACION} días adelante`);
  if (!L.slots(c).includes(d.hora)) throw new HttpError(400, 'Horario inválido');
  const cancha = await db.get('SELECT * FROM canchas WHERE id = ? AND complejo_id = ? AND activa = 1', [d.cancha_id, c.id]);
  if (!cancha) throw new HttpError(404, 'Cancha no encontrada');
  const extras = [];
  for (const e of d.extras) {
    const p = await db.get("SELECT id, nombre, precio FROM productos WHERE id = ? AND complejo_id = ? AND activo = 1 AND tipo = 'alquiler'", [e.producto_id, c.id]);
    if (!p) throw new HttpError(404, 'Extra no disponible');
    extras.push({ ...p, cantidad: e.cantidad });
  }
  const precioCancha = L.precio(await datosTarifas(c.id), c, cancha.id, d.fecha, d.hora);
  const total = precioCancha + extras.reduce((a, e) => a + e.precio * e.cantidad, 0);
  const pagoOnline = !!c.mp_token && c.sena_pct > 0;
  const sena = pagoOnline ? L.senaDe(total, c.sena_pct) : 0;
  const token = nuevoToken();
  await liberarVencidas();
  let rid;
  try {
    rid = await db.tx(async (t) => {
      const r = await t.run(`INSERT INTO reservas (complejo_id, cancha_id, fecha, hora, duracion, nombre, telefono, precio, sena, estado, origen, token, expira_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', ?, ?)`, [c.id, cancha.id, d.fecha, d.hora, c.duracion, d.nombre, d.telefono, total, sena,
        pagoOnline ? 'pendiente_pago' : 'confirmada', token, pagoOnline ? new Date(Date.now() + MINUTOS_SENA * 60000).toISOString() : null]);
      for (const e of extras) await t.run('INSERT INTO ventas (complejo_id, reserva_id, producto_id, descripcion, cantidad, precio_unit, pagado, incluido, fecha) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?)',
        [c.id, r.lastID, e.id, e.nombre, e.cantidad, e.precio, d.fecha]);
      return r.lastID;
    });
  } catch (e) {
    if (/UNIQUE constraint failed: reservas/.test(e.message)) throw new HttpError(409, 'Uy, alguien reservó ese turno recién. Elegí otro.');
    throw e;
  }
  if (!pagoOnline) return res.json({ token, estado: 'confirmada' });
  try {
    const url = await mp.crearPreferencia(descifrarTexto(c.mp_token), { reserva: { id: rid, sena, token }, complejo: c, cancha, frontend: FRONTEND_URL, publico: PUBLIC_URL });
    res.json({ token, estado: 'pendiente_pago', pago_url: url, sena, vence_en_min: MINUTOS_SENA });
  } catch (e) {
    console.error('[MP] preferencia', e.message);
    await db.run("UPDATE reservas SET estado = 'cancelada', nota = 'Error al iniciar el pago' WHERE id = ?", [rid]);
    throw new HttpError(502, 'No pudimos conectar con Mercado Pago. Probá de nuevo en un momento.');
  }
}));

// Devuelve SOLA la seña pagada por Mercado Pago de una reserva cancelada (con el token del club).
// Si MP no puede (sin saldo, más de 90 días, token inválido), queda en "Señas para devolver" con el motivo.
async function devolverSena(reservaId) {
  const r = await db.get('SELECT r.*, c.mp_token FROM reservas r JOIN complejos c ON c.id = r.complejo_id WHERE r.id = ?', [reservaId]);
  if (!r || r.estado !== 'cancelada' || !(r.cobrado > 0)) return { devuelta: false };
  if (r.mp_refund_id) return { devuelta: false, motivo: 'Esa seña ya se devolvió por Mercado Pago' };
  if (!r.mp_payment_id || !r.mp_token) {           // efectivo/transferencia: la devuelve el dueño a mano
    await db.run('UPDATE reservas SET requiere_devolucion = 1 WHERE id = ?', [r.id]);
    return { devuelta: false, motivo: 'La seña no se pagó por Mercado Pago: devolvela a mano' };
  }
  try {
    const dev = await mp.devolverPago(descifrarTexto(r.mp_token), r.mp_payment_id);
    const resto = Math.max(r.cobrado - r.sena, 0);                     // lo cobrado en el club aparte (raro) sigue a mano
    await db.run(`UPDATE reservas SET mp_refund_id = ?, cobrado = ?, requiere_devolucion = ?, nota = COALESCE(nota, 'Cancelada') || ' · seña devuelta por Mercado Pago' WHERE id = ?`,
      [String(dev.id || 'ok'), resto, resto > 0 ? 1 : 0, r.id]);
    return { devuelta: true, monto: r.sena };
  } catch (e) {
    console.error('[MP devolución]', r.id, e.message);
    const motivo = e.status === 400 ? 'Mercado Pago no la aceptó (saldo insuficiente o pago de más de 90 días)' : 'No se pudo conectar con Mercado Pago';
    await db.run('UPDATE reservas SET requiere_devolucion = 1 WHERE id = ?', [r.id]);
    return { devuelta: false, motivo };
  }
}

// aplica un pago de MP (ya verificado contra la API) a la reserva
async function aplicarPago(complejo, pago) {
  const m = /^r:(\d+)$/.exec(pago.external_reference || '');
  if (!m) return null;
  const r = await db.get('SELECT * FROM reservas WHERE id = ? AND complejo_id = ?', [Number(m[1]), complejo.id]);
  if (!r || pago.status !== 'approved' || Number(pago.transaction_amount) + 0.01 < r.sena) return r;
  if (r.mp_payment_id) return r;                                     // ya aplicado (idempotente)
  if (r.estado === 'pendiente_pago') {
    await db.run("UPDATE reservas SET estado = 'confirmada', cobrado = cobrado + ?, mp_payment_id = ?, expira_at = NULL WHERE id = ? AND mp_payment_id IS NULL", [r.sena, String(pago.id), r.id]);
  } else if (r.estado === 'cancelada') {
    // pagó tarde: si el turno sigue libre se reactiva; si no, queda marcado para devolver la seña
    try { await db.run("UPDATE reservas SET estado = 'confirmada', cobrado = cobrado + ?, mp_payment_id = ?, expira_at = NULL, nota = 'Seña pagada tarde' WHERE id = ?", [r.sena, String(pago.id), r.id]) }
    catch {
      await db.run("UPDATE reservas SET mp_payment_id = ?, cobrado = cobrado + ?, requiere_devolucion = 1, nota = 'Pagó la seña pero el turno ya estaba ocupado' WHERE id = ?", [String(pago.id), r.sena, r.id]);
      await devolverSena(r.id);
    }
  }
  return db.get('SELECT * FROM reservas WHERE id = ?', [r.id]);
}

app.post('/api/mp/webhook/:complejo', h(async (req, res) => {
  res.sendStatus(200); // MP solo necesita el 200; lo procesamos igual
  const pid = req.body?.data?.id || req.query['data.id'] || (req.query.topic === 'payment' && req.query.id);
  const c = await db.get('SELECT * FROM complejos WHERE id = ?', [Number(req.params.complejo) || 0]);
  if (!pid || !c?.mp_token || !/^\d{1,20}$/.test(String(pid))) return;
  try { await aplicarPago(c, await mp.obtenerPago(descifrarTexto(c.mp_token), pid)) } catch (e) { console.error('[MP webhook]', e.message) }
}));

// --- reserva por link (el jugador ve, verifica el pago o cancela sin registrarse)
async function reservaPorToken(token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw new HttpError(404, 'Reserva no encontrada');
  const r = await db.get(`SELECT r.*, k.nombre AS cancha, k.deporte, c.nombre AS complejo, c.slug, c.whatsapp, c.direccion, c.cancelacion_horas
    FROM reservas r JOIN canchas k ON k.id = r.cancha_id JOIN complejos c ON c.id = r.complejo_id WHERE r.token = ?`, [token]);
  if (!r) throw new HttpError(404, 'Reserva no encontrada');
  r.extras = await db.all('SELECT descripcion, cantidad, precio_unit FROM ventas WHERE reserva_id = ?', [r.id]);
  return r;
}
// minutos que faltan para el turno (hora de Argentina)
const minutosParaTurno = (r) => { const a = L.ahoraArg(); return (new Date(r.fecha + 'T00:00:00Z') - new Date(a.fecha + 'T00:00:00Z')) / 60000 + r.hora - a.min };
// el jugador puede cancelar online: si todavía no pagó, siempre; si está confirmada, hasta X hs antes
const cancelable = (r) => r.estado === 'pendiente_pago' || (r.estado === 'confirmada' && minutosParaTurno(r) >= r.cancelacion_horas * 60);
const publica = (r) => ({ estado: r.estado, cancelable: cancelable(r), fecha: r.fecha, hora: L.hhmm(r.hora), duracion: r.duracion, cancha: r.cancha, deporte: r.deporte, complejo: r.complejo,
  slug: r.slug, whatsapp: r.whatsapp, direccion: r.direccion, nombre: r.nombre.split(' ')[0], precio: r.precio, sena: r.sena, cobrado: r.cobrado,
  expira_at: r.expira_at, extras: r.extras, cancelacion_horas: r.cancelacion_horas, nota: r.estado === 'cancelada' ? r.nota : null, sena_devuelta: r.estado === 'cancelada' && !!r.mp_refund_id });

app.get('/api/reserva/:token', h(async (req, res) => { await liberarVencidas(); res.json(publica(await reservaPorToken(req.params.token))) }));
// al volver de MP: se consulta el pago a MP (no se cree en el parámetro de la URL)
app.post('/api/reserva/:token/verificar', h(async (req, res) => {
  const r = await reservaPorToken(req.params.token);
  const { payment_id } = parse(z.object({ payment_id: z.string().regex(/^\d{1,20}$/) }), req.body || {});
  const c = await db.get('SELECT * FROM complejos WHERE id = ?', [r.complejo_id]);
  if (c.mp_token) {
    try {
      const pago = await mp.obtenerPago(descifrarTexto(c.mp_token), payment_id);
      if (pago.external_reference === `r:${r.id}`) await aplicarPago(c, pago);
    } catch (e) { console.error('[MP verificar]', e.message) }
  }
  res.json(publica(await reservaPorToken(req.params.token)));
}));
app.post('/api/reserva/:token/cancelar', h(async (req, res) => {
  const r = await reservaPorToken(req.params.token);
  if (!['confirmada', 'pendiente_pago'].includes(r.estado)) throw new HttpError(409, `La reserva ya está ${r.estado.replace('_', ' ')}.`);
  if (!cancelable(r)) throw new HttpError(409, `Solo se puede cancelar online hasta ${r.cancelacion_horas} hs antes. Escribile al club.`);
  await db.run(`UPDATE reservas SET estado = 'cancelada', nota = 'Cancelada por el jugador', requiere_devolucion = CASE WHEN cobrado > 0 THEN 1 ELSE 0 END WHERE id = ?`, [r.id]);
  if (r.cobrado > 0) await devolverSena(r.id);
  res.json(publica(await reservaPorToken(req.params.token)));
}));

// ------------------------------------------------------------------ panel del dueño
const miComplejo = (u) => db.get('SELECT * FROM complejos WHERE id = ?', [u.complejo_id]);
const canchaMia = async (u, cid) => { const k = await db.get('SELECT * FROM canchas WHERE id = ? AND complejo_id = ?', [cid, u.complejo_id]); if (!k) throw new HttpError(404, 'Cancha no encontrada'); return k };
const reservaMia = async (u, rid) => { const r = await db.get('SELECT * FROM reservas WHERE id = ? AND complejo_id = ?', [rid, u.complejo_id]); if (!r) throw new HttpError(404, 'Reserva no encontrada'); return r };
// Tarea programada (Vercel Cron, 1 vez por día): libera señas vencidas y genera los turnos fijos de las próximas semanas.
// Vercel manda "Authorization: Bearer <CRON_SECRET>"; sin ese secreto no se ejecuta.
app.get('/api/cron/mantenimiento', h(async (req, res) => {
  const s = process.env.CRON_SECRET;
  if (!s || req.headers.authorization !== `Bearer ${s}`) return res.status(401).json({ error: 'No autorizado' });
  await mantenimiento();
  res.json({ ok: true });
}));

app.use('/api/admin', auth, (req, res, next) => req.path.startsWith('/complejos') || req.path.startsWith('/saas') ? next() : soloDueno(req, res, next));

app.get('/api/admin/grilla', h(async (req, res) => {
  const { fecha: f } = parse(z.object({ fecha }), req.query);
  const c = await miComplejo(req.user);
  const canchas = await grillaDia(c, f);
  const reservas = await db.all(`SELECT id, cancha_id, hora, nombre, telefono, precio, sena, cobrado, estado, origen, fijo_id, requiere_devolucion, nota, token
    FROM reservas WHERE complejo_id = ? AND fecha = ? AND estado != 'cancelada' ORDER BY hora`, [c.id, f]);
  const ventas = await db.all('SELECT id, reserva_id, descripcion, cantidad, precio_unit, pagado, incluido FROM ventas WHERE complejo_id = ? AND reserva_id IN (SELECT id FROM reservas WHERE complejo_id = ? AND fecha = ?)', [c.id, c.id, f]);
  for (const r of reservas) { r.hora_txt = L.hhmm(r.hora); r.extras = ventas.filter(v => v.reserva_id === r.id) }
  const devoluciones = await db.all("SELECT id, fecha, hora, nombre, telefono, cobrado, CASE WHEN mp_payment_id IS NOT NULL AND mp_refund_id IS NULL THEN 1 ELSE 0 END AS por_mp FROM reservas WHERE complejo_id = ? AND requiere_devolucion = 1 ORDER BY fecha DESC LIMIT 20", [c.id]);
  // canceladas del día (las que el jugador o el club cancelaron, o pagaron tarde): quién canceló y qué pasó con la seña
  const canc = await db.all(`SELECT r.id, r.hora, r.nombre, r.telefono, r.sena, r.cobrado, r.nota, r.requiere_devolucion, r.mp_payment_id, r.mp_refund_id, k.nombre AS cancha
    FROM reservas r JOIN canchas k ON k.id = r.cancha_id WHERE r.complejo_id = ? AND r.fecha = ? AND r.estado = 'cancelada'
    AND COALESCE(r.nota, '') NOT IN ('Seña no pagada a tiempo', 'Error al iniciar el pago', 'Turno fijo dado de baja', 'Turno fijo pausado') ORDER BY r.hora, r.id`, [c.id, f]);
  const canceladas = canc.map(r => {
    const nota = r.nota || '';
    const quien = /jugador/.test(nota) ? 'jugador' : /club/.test(nota) ? 'club' : /ocupado/.test(nota) ? 'pago_tarde' : 'otro';
    const sena = r.mp_refund_id ? 'devuelta_mp' : r.requiere_devolucion ? 'falta_devolver' : /devuelta/i.test(nota) ? 'devuelta_mano' : 'sin_sena';
    return { id: r.id, hora: L.hhmm(r.hora), cancha: r.cancha, nombre: r.nombre, telefono: r.telefono, quien, sena, monto: sena === 'falta_devolver' ? r.cobrado : sena === 'sin_sena' ? 0 : r.sena,
      por_mp: !!(r.requiere_devolucion && r.mp_payment_id && !r.mp_refund_id) };
  });
  res.json({ fecha: f, duracion: c.duracion, canchas, reservas, canceladas, devoluciones: devoluciones.map(d => ({ ...d, hora: L.hhmm(d.hora) })) });
}));

app.post('/api/admin/reservas', h(async (req, res) => {
  const d = parse(z.object({ cancha_id: id, fecha, hora, nombre: nombrePersona, telefono: telefono.optional().or(z.literal('').transform(() => undefined)) }), req.body || {});
  const c = await miComplejo(req.user);
  const k = await canchaMia(req.user, d.cancha_id);
  if (!L.slots(c).includes(d.hora)) throw new HttpError(400, 'Horario inválido');
  const p = L.precio(await datosTarifas(c.id), c, k.id, d.fecha, d.hora);
  try {
    const r = await db.run(`INSERT INTO reservas (complejo_id, cancha_id, fecha, hora, duracion, nombre, telefono, precio, estado, origen, token)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmada', 'mostrador', ?)`, [c.id, k.id, d.fecha, d.hora, c.duracion, d.nombre, d.telefono || null, p, nuevoToken()]);
    res.json({ id: r.lastID });
  } catch (e) { if (/UNIQUE/.test(e.message)) throw new HttpError(409, 'Ese turno ya está ocupado'); throw e }
}));
app.patch('/api/admin/reservas/:id', h(async (req, res) => {
  const r = await reservaMia(req.user, parse(id, req.params.id));
  const { estado } = parse(z.object({ estado: z.enum(['confirmada', 'jugada', 'ausente', 'cancelada']) }), req.body || {});
  try { await db.run('UPDATE reservas SET estado = ?, expira_at = NULL WHERE id = ?', [estado, r.id]) }
  catch (e) { if (/UNIQUE/.test(e.message)) throw new HttpError(409, 'No se puede reactivar: el turno ya lo tomó otra persona'); throw e }
  if (estado === 'cancelada' && r.estado !== 'cancelada') {
    await db.run("UPDATE reservas SET nota = 'Cancelada por el club' WHERE id = ?", [r.id]);
    if (r.cobrado > 0) return res.json({ ok: true, devolucion: await devolverSena(r.id) });
  }
  res.json({ ok: true });
}));
// cobrar el total (saldo de cancha + extras) en el club
app.post('/api/admin/reservas/:id/cobrar', h(async (req, res) => {
  const r = await reservaMia(req.user, parse(id, req.params.id));
  if (r.estado === 'cancelada') throw new HttpError(409, 'La reserva está cancelada');
  await db.tx(async (t) => {
    // el precio ya incluye los extras elegidos al reservar (incluido = 1); los agregados después en el club se suman aparte
    const agregados = await t.get('SELECT COALESCE(SUM(cantidad * precio_unit), 0) s FROM ventas WHERE reserva_id = ? AND pagado = 0 AND incluido = 0', [r.id]);
    const aCobrar = Math.max(r.precio - r.cobrado, 0) + agregados.s;
    await t.run("UPDATE reservas SET cobrado = cobrado + ?, estado = CASE WHEN estado IN ('confirmada', 'pendiente_pago') THEN 'jugada' ELSE estado END WHERE id = ?", [aCobrar, r.id]);
    await t.run('UPDATE ventas SET pagado = 1 WHERE reserva_id = ?', [r.id]);
  });
  res.json({ ok: true });
}));
// reintentar la devolución automática por Mercado Pago
app.post('/api/admin/reservas/:id/devolver-mp', h(async (req, res) => {
  const r = await reservaMia(req.user, parse(id, req.params.id));
  if (!r.requiere_devolucion) throw new HttpError(409, 'Esta seña no está pendiente de devolución');
  const d = await devolverSena(r.id);
  if (!d.devuelta) throw new HttpError(409, d.motivo);
  res.json({ ok: true, ...d });
}));
app.post('/api/admin/reservas/:id/devuelta', h(async (req, res) => {
  const r = await reservaMia(req.user, parse(id, req.params.id));
  await db.run("UPDATE reservas SET requiere_devolucion = 0, cobrado = 0, nota = COALESCE(nota, 'Cancelada') || ' · seña devuelta a mano' WHERE id = ?", [r.id]);
  res.json({ ok: true });
}));

// --- ventas (bebidas, alquiler de paletas): a una reserva o de mostrador
app.post('/api/admin/ventas', h(async (req, res) => {
  const d = parse(z.object({ producto_id: id, cantidad: z.coerce.number().int().min(1).max(50), reserva_id: id.optional().nullable(), pagado: z.boolean().default(true) }), req.body || {});
  const p = await db.get('SELECT * FROM productos WHERE id = ? AND complejo_id = ? AND activo = 1', [d.producto_id, req.user.complejo_id]);
  if (!p) throw new HttpError(404, 'Producto no encontrado');
  let f = L.ahoraArg().fecha;
  if (d.reserva_id) f = (await reservaMia(req.user, d.reserva_id)).fecha;
  // vendido a una reserva: se cobra al final junto con la cancha (pagado = 0)
  const r = await db.run('INSERT INTO ventas (complejo_id, reserva_id, producto_id, descripcion, cantidad, precio_unit, pagado, fecha) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [req.user.complejo_id, d.reserva_id || null, p.id, p.nombre, d.cantidad, p.precio, d.reserva_id ? 0 : 1, f]);
  res.json({ id: r.lastID });
}));
app.delete('/api/admin/ventas/:id', h(async (req, res) => {
  const r = await db.run('DELETE FROM ventas WHERE id = ? AND complejo_id = ?', [parse(id, req.params.id), req.user.complejo_id]);
  if (!r.changes) throw new HttpError(404, 'Venta no encontrada');
  res.json({ ok: true });
}));

// --- turnos fijos semanales
// pausa del turno fijo: ese día no se agenda (las fechas pausadas van de pausa_desde a pausa_hasta, inclusive)
const enPausa = (f, d) => !!(f.pausa_desde && f.pausa_hasta && d >= f.pausa_desde && d <= f.pausa_hasta);
const NOTA_PAUSA = 'Turno fijo pausado';

async function generarFijo(f, c, hasta) {
  const tarifas = await datosTarifas(c.id);
  const hoy = L.ahoraArg().fecha;
  let d = f.desde < hoy ? hoy : f.desde, creados = 0; const choques = [];
  while (L.diaSemana(d) !== f.dia_semana) d = L.sumarDias(d, 1);
  for (; d <= hasta; d = L.sumarDias(d, 7)) {
    if (L.yaPaso(d, f.hora) || enPausa(f, d)) continue;
    const ya = await db.get("SELECT id, fijo_id FROM reservas WHERE cancha_id = ? AND fecha = ? AND hora = ? AND estado != 'cancelada'", [f.cancha_id, d, f.hora]);
    if (ya) { if (ya.fijo_id !== f.id) choques.push(d); continue }
    // "omitida" = el club o el jugador lo cancelaron a mano; las cancelaciones por pausa no cuentan (se reagendan al reanudar)
    const omitida = await db.get("SELECT 1 FROM reservas WHERE fijo_id = ? AND fecha = ? AND estado = 'cancelada' AND COALESCE(nota, '') != ?", [f.id, d, NOTA_PAUSA]);
    if (omitida) continue; // ese día lo cancelaron a mano: no se vuelve a crear
    try {
      await db.run(`INSERT INTO reservas (complejo_id, cancha_id, fecha, hora, duracion, nombre, telefono, precio, estado, origen, fijo_id, token)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmada', 'fijo', ?, ?)`, [c.id, f.cancha_id, d, f.hora, c.duracion, f.nombre, f.telefono, L.precio(tarifas, c, f.cancha_id, d, f.hora), f.id, nuevoToken()]);
      creados++;
    } catch { choques.push(d) }
  }
  return { creados, choques };
}
app.get('/api/admin/fijos', h(async (req, res) => {
  const rows = await db.all(`SELECT f.*, k.nombre AS cancha FROM fijos f JOIN canchas k ON k.id = f.cancha_id WHERE f.complejo_id = ? AND f.activo = 1 ORDER BY f.dia_semana, f.hora`, [req.user.complejo_id]);
  res.json(rows.map(f => ({ ...f, hora: L.hhmm(f.hora) })));
}));
const fijoMio = async (u, fid) => {
  const f = await db.get('SELECT * FROM fijos WHERE id = ? AND complejo_id = ? AND activo = 1', [fid, u.complejo_id]);
  if (!f) throw new HttpError(404, 'Turno fijo no encontrado');
  return f;
};
app.post('/api/admin/fijos', h(async (req, res) => {
  const d = parse(z.object({ cancha_id: id, dia_semana: z.coerce.number().int().min(0).max(6), hora, nombre: nombrePersona,
    telefono: telefono.optional().or(z.literal('').transform(() => undefined)), desde: fecha.optional() }), req.body || {});
  const c = await miComplejo(req.user);
  await canchaMia(req.user, d.cancha_id);
  if (!L.slots(c).includes(d.hora)) throw new HttpError(400, 'Horario inválido');
  // no puede haber dos turnos fijos en la misma cancha, el mismo día de la semana y a la misma hora
  const otro = await db.get('SELECT nombre FROM fijos WHERE complejo_id = ? AND cancha_id = ? AND dia_semana = ? AND hora = ? AND activo = 1', [c.id, d.cancha_id, d.dia_semana, d.hora]);
  if (otro) throw new HttpError(409, `Ya hay un turno fijo de "${otro.nombre}" en esa cancha, ese día y ese horario`);
  const desde = d.desde || L.ahoraArg().fecha;
  const r = await db.run('INSERT INTO fijos (complejo_id, cancha_id, dia_semana, hora, nombre, telefono, desde) VALUES (?, ?, ?, ?, ?, ?, ?)', [c.id, d.cancha_id, d.dia_semana, d.hora, d.nombre, d.telefono || null, desde]);
  const f = await db.get('SELECT * FROM fijos WHERE id = ?', [r.lastID]);
  const g = await generarFijo(f, c, L.sumarDias(L.ahoraArg().fecha, SEMANAS_FIJOS * 7));
  res.json({ id: r.lastID, ...g });
}));
// pausar: entre dos fechas (inclusive; un solo día = mismo día). Los turnos ya agendados en ese rango se liberan
// (no se cobran; si ya tienen cobro, quedan y el club decide). Al terminar la pausa, el turno vuelve solo.
app.patch('/api/admin/fijos/:id/pausa', h(async (req, res) => {
  const f = await fijoMio(req.user, parse(id, req.params.id));
  const d = parse(z.object({ desde: fecha, hasta: fecha }), req.body || {});
  const hoy = L.ahoraArg().fecha;
  const desde = d.desde < hoy ? hoy : d.desde;
  if (d.hasta < desde) throw new HttpError(400, 'La pausa tiene que terminar en la fecha o después de empezar');
  if (d.hasta > L.sumarDias(hoy, 365)) throw new HttpError(400, 'La pausa no puede durar más de un año');
  const agendados =(await db.all("SELECT id, fecha, hora, cobrado FROM reservas WHERE fijo_id = ? AND estado = 'confirmada' AND fecha BETWEEN ? AND ?", [f.id, desde, d.hasta]))
    .filter(r => !L.yaPaso(r.fecha, r.hora));
  const liberables = agendados.filter(r => !(r.cobrado > 0));
  await db.tx(async (t) => {
    await t.run('UPDATE fijos SET pausa_desde = ?, pausa_hasta = ? WHERE id = ?', [desde, d.hasta, f.id]);
    for (const r of liberables) await t.run("UPDATE reservas SET estado = 'cancelada', nota = ? WHERE id = ?", [NOTA_PAUSA, r.id]);
  });
  res.json({ ok: true, desde, hasta: d.hasta, liberados: liberables.length, con_cobro: agendados.length - liberables.length });
}));
// reanudar a mano: vuelve a agendar las fechas que estaban pausadas
app.post('/api/admin/fijos/:id/reanudar', h(async (req, res) => {
  const f = await fijoMio(req.user, parse(id, req.params.id));
  await db.run('UPDATE fijos SET pausa_desde = NULL, pausa_hasta = NULL WHERE id = ?', [f.id]);
  const c = await miComplejo(req.user);
  const g = await generarFijo({ ...f, pausa_desde: null, pausa_hasta: null }, c, L.sumarDias(L.ahoraArg().fecha, SEMANAS_FIJOS * 7));
  res.json({ ok: true, ...g });
}));
app.delete('/api/admin/fijos/:id', h(async (req, res) => {
  const fid = parse(id, req.params.id);
  const f = await db.get('SELECT * FROM fijos WHERE id = ? AND complejo_id = ?', [fid, req.user.complejo_id]);
  if (!f) throw new HttpError(404, 'Turno fijo no encontrado');
  const a = L.ahoraArg();
  await db.tx(async (t) => {
    await t.run('UPDATE fijos SET activo = 0 WHERE id = ?', [fid]);
    await t.run("UPDATE reservas SET estado = 'cancelada', nota = 'Turno fijo dado de baja' WHERE fijo_id = ? AND estado = 'confirmada' AND (fecha > ? OR (fecha = ? AND hora > ?))", [fid, a.fecha, a.fecha, a.min]);
  });
  res.json({ ok: true });
}));

// --- canchas, tarifas, productos
app.get('/api/admin/config', h(async (req, res) => {
  const c = await miComplejo(req.user);
  const canchas = await db.all('SELECT * FROM canchas WHERE complejo_id = ? ORDER BY orden, id', [c.id]);
  const tarifas = (await db.all('SELECT * FROM tarifas WHERE complejo_id = ? ORDER BY dias, desde', [c.id])).map(t => ({ ...t, desde: L.hhmm(t.desde), hasta: t.hasta >= 1440 ? '24:00' : L.hhmm(t.hasta) }));
  const productos = await db.all('SELECT * FROM productos WHERE complejo_id = ? AND activo = 1 ORDER BY tipo, nombre', [c.id]);
  const plan = PLANES[c.plan] || PLANES.club;
  res.json({ complejo: { nombre: c.nombre, slug: c.slug, direccion: c.direccion, whatsapp: c.whatsapp, apertura: L.hhmm(c.apertura), cierre: c.cierre >= 1440 ? '24:00' : L.hhmm(c.cierre),
    duracion: c.duracion, sena_pct: c.sena_pct, cancelacion_horas: c.cancelacion_horas, precio_base: c.precio_base, mp_configurado: !!c.mp_token, plan: plan.nombre, limite_canchas: plan.canchas === Infinity ? null : plan.canchas,
    suscripcion_desde: c.suscripcion_desde, suscripcion_vence: c.suscripcion_vence },
    canchas, tarifas, productos, frontend: FRONTEND_URL });
}));
app.patch('/api/admin/complejo', h(async (req, res) => {
  const d = parse(z.object({ direccion: texto(0, 120).optional(), whatsapp: z.string().transform(v => v.replace(/\D/g, '')).pipe(z.string().regex(/^(\d{10,15})?$/, 'WhatsApp: 549 + característica + número')).optional(),
    apertura: hora.optional(), cierre: hora.optional(), duracion: z.coerce.number().refine(v => [60, 90, 120].includes(v), 'Duración: 60, 90 o 120').optional(),
    sena_pct: z.coerce.number().int().min(0).max(100).optional(), cancelacion_horas: z.coerce.number().int().min(0).max(168).optional(), precio_base: z.coerce.number().min(0).max(10000000).optional(),
    mp_token: z.string().trim().max(200).regex(/^((APP_USR|TEST)-[A-Za-z0-9_-]+)?$/, 'El Access Token de Mercado Pago empieza con APP_USR- (o TEST- para pruebas)').optional() }), req.body || {});
  const c = await miComplejo(req.user);
  const ap = d.apertura ?? c.apertura, ci = d.cierre ?? c.cierre;
  if (ci - ap < (d.duracion ?? c.duracion)) throw new HttpError(400, 'El horario de cierre tiene que ser después de la apertura');
  if ((d.apertura !== undefined || d.duracion !== undefined) && (await db.get("SELECT 1 FROM reservas WHERE complejo_id = ? AND estado IN ('confirmada','pendiente_pago') AND fecha >= ?", [c.id, L.ahoraArg().fecha])))
    if ((d.apertura ?? c.apertura) !== c.apertura || (d.duracion ?? c.duracion) !== c.duracion) throw new HttpError(409, 'Hay reservas futuras: no se puede cambiar la apertura ni la duración de los turnos (los horarios dejarían de coincidir).');
  const sets = [], p = [];
  for (const k of ['direccion', 'whatsapp', 'apertura', 'cierre', 'duracion', 'sena_pct', 'cancelacion_horas', 'precio_base']) if (d[k] !== undefined) { sets.push(`${k} = ?`); p.push(d[k]) }
  if (d.mp_token !== undefined) { sets.push('mp_token = ?'); p.push(d.mp_token ? cifrarTexto(d.mp_token) : null) }
  if (sets.length) await db.run(`UPDATE complejos SET ${sets.join(', ')} WHERE id = ?`, [...p, c.id]);
  res.json({ ok: true });
}));
const canchaSchema = z.object({ nombre: texto(2, 40), deporte: z.enum(DEPORTES), techada: z.coerce.boolean().default(false) });
app.post('/api/admin/canchas', h(async (req, res) => {
  const d = parse(canchaSchema, req.body || {});
  const c = await miComplejo(req.user);
  const plan = PLANES[c.plan] || PLANES.club;
  const n = await db.get('SELECT COUNT(*) n FROM canchas WHERE complejo_id = ? AND activa = 1', [c.id]);
  if (n.n >= plan.canchas) throw new HttpError(403, `Tu plan ${plan.nombre} incluye hasta ${plan.canchas} canchas. Pasate a un plan mayor para agregar más.`);
  const r = await db.run('INSERT INTO canchas (complejo_id, nombre, deporte, techada, orden) VALUES (?, ?, ?, ?, ?)', [c.id, d.nombre, d.deporte, d.techada ? 1 : 0, n.n + 1]);
  res.json({ id: r.lastID });
}));
app.put('/api/admin/canchas/:id', h(async (req, res) => {
  const k = await canchaMia(req.user, parse(id, req.params.id));
  const d = parse(canchaSchema, req.body || {});
  await db.run('UPDATE canchas SET nombre = ?, deporte = ?, techada = ? WHERE id = ?', [d.nombre, d.deporte, d.techada ? 1 : 0, k.id]);
  res.json({ ok: true });
}));
app.delete('/api/admin/canchas/:id', h(async (req, res) => {
  const k = await canchaMia(req.user, parse(id, req.params.id));
  const a = L.ahoraArg();
  if (await db.get("SELECT 1 FROM reservas WHERE cancha_id = ? AND estado IN ('confirmada','pendiente_pago') AND fecha >= ?", [k.id, a.fecha]))
    throw new HttpError(409, 'La cancha tiene reservas futuras. Cancelalas o movelas antes de darla de baja.');
  await db.run('UPDATE canchas SET activa = 0 WHERE id = ?', [k.id]);
  await db.run('UPDATE fijos SET activo = 0 WHERE cancha_id = ?', [k.id]);
  res.json({ ok: true });
}));
app.post('/api/admin/tarifas', h(async (req, res) => {
  const d = parse(z.object({ cancha_id: id.optional().nullable(), dias: z.enum(['semana', 'finde']), desde: hora, hasta: hora, precio: z.coerce.number().min(0).max(10000000) }), req.body || {});
  if (d.hasta <= d.desde) throw new HttpError(400, 'La franja tiene que terminar después de empezar');
  if (d.cancha_id) await canchaMia(req.user, d.cancha_id);
  const pisa = await db.get('SELECT 1 FROM tarifas WHERE complejo_id = ? AND dias = ? AND cancha_id IS NOT DISTINCT FROM ? AND desde < ? AND hasta > ?', [req.user.complejo_id, d.dias, d.cancha_id || null, d.hasta, d.desde]);
  if (pisa) throw new HttpError(409, 'Esa franja se superpone con otra tarifa');
  const r = await db.run('INSERT INTO tarifas (complejo_id, cancha_id, dias, desde, hasta, precio) VALUES (?, ?, ?, ?, ?, ?)', [req.user.complejo_id, d.cancha_id || null, d.dias, d.desde, d.hasta, d.precio]);
  res.json({ id: r.lastID });
}));
app.delete('/api/admin/tarifas/:id', h(async (req, res) => {
  const r = await db.run('DELETE FROM tarifas WHERE id = ? AND complejo_id = ?', [parse(id, req.params.id), req.user.complejo_id]);
  if (!r.changes) throw new HttpError(404, 'Tarifa no encontrada');
  res.json({ ok: true });
}));
app.post('/api/admin/productos', h(async (req, res) => {
  const d = parse(z.object({ nombre: texto(2, 40), precio: z.coerce.number().min(0).max(10000000), tipo: z.enum(['bebida', 'alquiler', 'otro']) }), req.body || {});
  const r = await db.run('INSERT INTO productos (complejo_id, nombre, precio, tipo) VALUES (?, ?, ?, ?)', [req.user.complejo_id, d.nombre, d.precio, d.tipo]);
  res.json({ id: r.lastID });
}));
app.delete('/api/admin/productos/:id', h(async (req, res) => {
  const r = await db.run('UPDATE productos SET activo = 0 WHERE id = ? AND complejo_id = ?', [parse(id, req.params.id), req.user.complejo_id]);
  if (!r.changes) throw new HttpError(404, 'Producto no encontrado');
  res.json({ ok: true });
}));

// --- caja: facturación por cancha y por extras
app.get('/api/admin/caja', h(async (req, res) => {
  const q = parse(z.object({ desde: fecha, hasta: fecha }), req.query);
  const cid = req.user.complejo_id;
  const porCancha = await db.all(`SELECT k.id, k.nombre, k.deporte,
      COUNT(r.id) AS turnos, COALESCE(SUM(CASE WHEN r.estado = 'ausente' THEN 1 ELSE 0 END), 0) AS ausentes,
      COALESCE(SUM(r.cobrado), 0) AS cobrado
    FROM canchas k LEFT JOIN reservas r ON r.cancha_id = k.id AND r.fecha BETWEEN ? AND ? AND r.estado IN ('jugada', 'ausente', 'confirmada')
    WHERE k.complejo_id = ? GROUP BY k.id ORDER BY k.orden, k.id`, [q.desde, q.hasta, cid]);
  // extras: lo cobrado dentro de una reserva ya está en "cobrado" de la cancha cuando se cobra junto; acá se separa para el reporte
  const extras = await db.all(`SELECT descripcion, SUM(cantidad) AS cantidad, SUM(cantidad * precio_unit) AS total FROM ventas
    WHERE complejo_id = ? AND fecha BETWEEN ? AND ? AND pagado = 1 GROUP BY descripcion ORDER BY total DESC`, [cid, q.desde, q.hasta]);
  const extrasEnReservas = await db.get(`SELECT COALESCE(SUM(cantidad * precio_unit), 0) s FROM ventas WHERE complejo_id = ? AND fecha BETWEEN ? AND ? AND pagado = 1 AND reserva_id IS NOT NULL`, [cid, q.desde, q.hasta]);
  for (const k of porCancha) {
    const ex = await db.get(`SELECT COALESCE(SUM(v.cantidad * v.precio_unit), 0) s FROM ventas v JOIN reservas r ON r.id = v.reserva_id WHERE r.cancha_id = ? AND v.fecha BETWEEN ? AND ? AND v.pagado = 1`, [k.id, q.desde, q.hasta]);
    k.cancha = k.cobrado - ex.s; // solo alquiler de la cancha
  }
  const senasOnline = await db.get(`SELECT COALESCE(SUM(sena), 0) s, COUNT(*) n FROM reservas WHERE complejo_id = ? AND fecha BETWEEN ? AND ? AND mp_payment_id IS NOT NULL AND requiere_devolucion = 0`, [cid, q.desde, q.hasta]);
  const totalCanchas = porCancha.reduce((a, k) => a + k.cancha, 0), totalExtras = extras.reduce((a, e) => a + e.total, 0);
  res.json({ porCancha, extras, senas_online: senasOnline, total_canchas: totalCanchas, total_extras: totalExtras, total: totalCanchas + totalExtras, extras_en_reservas: extrasEnReservas.s });
}));

// ------------------------------------------------------------------ superadmin (dueño del SaaS)
app.get('/api/admin/complejos', soloSuper, h(async (req, res) => {
  res.json(await db.all(`SELECT c.id, c.nombre, c.slug, c.plan, c.activo, c.created_at, c.suscripcion_desde, c.suscripcion_vence, (SELECT COUNT(*) FROM canchas k WHERE k.complejo_id = c.id AND k.activa = 1) canchas,
    (SELECT email FROM usuarios u WHERE u.complejo_id = c.id AND u.rol = 'OWNER' LIMIT 1) dueno FROM complejos c WHERE c.slug != 'saas-admin' ORDER BY c.id DESC`));
}));
app.post('/api/admin/complejos', soloSuper, h(async (req, res) => {
  const d = parse(z.object({ nombre: texto(2, 80), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,40}$/, 'Link: 3 a 40 letras minúsculas, números o guiones'),
    plan: z.enum(Object.keys(PLANES)).default('club'), email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(8, 'La contraseña debe tener 8+ caracteres').max(200),
    deporte: z.enum(DEPORTES).default('padel'), suscripcion_desde: fechaONull, suscripcion_vence: fechaONull }), req.body || {});
  const hash = await bcrypt.hash(d.password, 10);
  const hoy = L.ahoraArg().fecha;
  const sDesde = d.suscripcion_desde === undefined ? hoy : d.suscripcion_desde;
  const sVence = d.suscripcion_vence === undefined ? L.sumarDias(hoy, 30) : d.suscripcion_vence;
  if (sDesde && sVence && sVence < sDesde) throw new HttpError(400, 'El vencimiento de la suscripción tiene que ser después del inicio');
  try {
    const cid = await db.tx(async (t) => {
      const c = await t.run('INSERT INTO complejos (nombre, slug, plan, suscripcion_desde, suscripcion_vence) VALUES (?, ?, ?, ?, ?)', [d.nombre, d.slug, d.plan, sDesde, sVence]);
      await t.run("INSERT INTO usuarios (complejo_id, email, password_hash, rol) VALUES (?, ?, ?, 'OWNER')", [c.lastID, d.email, hash]);
      // arranque rápido: 2 canchas + tarifas típicas (noche y finde más caros) + alquiler de paletas/pelotas
      const nombre = { padel: 'Pádel', futbol5: 'Fútbol 5', tenis: 'Tenis' }[d.deporte];
      for (const i of [1, 2]) await t.run('INSERT INTO canchas (complejo_id, nombre, deporte, orden) VALUES (?, ?, ?, ?)', [c.lastID, `${nombre} ${i}`, d.deporte, i]);
      for (const [dias, desde, hasta, precio] of [['semana', 480, 1080, 20000], ['semana', 1080, 1440, 28000], ['finde', 480, 1440, 26000]])
        await t.run('INSERT INTO tarifas (complejo_id, dias, desde, hasta, precio) VALUES (?, ?, ?, ?, ?)', [c.lastID, dias, desde, hasta, precio]);
      if (d.deporte !== 'futbol5') await t.run("INSERT INTO productos (complejo_id, nombre, precio, tipo) VALUES (?, 'Alquiler de paleta', 3000, 'alquiler'), (?, 'Tubo de pelotas', 6000, 'alquiler')", [c.lastID, c.lastID]);
      await t.run("INSERT INTO productos (complejo_id, nombre, precio, tipo) VALUES (?, 'Agua 500ml', 1500, 'bebida'), (?, 'Gatorade', 2500, 'bebida')", [c.lastID, c.lastID]);
      return c.lastID;
    });
    res.json({ id: cid });
  } catch (e) {
    if (/complejos.slug/.test(e.message)) throw new HttpError(400, 'Ese link ya está en uso');
    if (/usuarios.email/.test(e.message)) throw new HttpError(400, 'Ese email ya está registrado');
    throw e;
  }
}));
app.patch('/api/admin/complejos/:id', soloSuper, h(async (req, res) => {
  const cid = parse(id, req.params.id);
  const d = parse(z.object({ activo: z.boolean().optional(), plan: z.enum(Object.keys(PLANES)).optional(), suscripcion_desde: fechaONull, suscripcion_vence: fechaONull }), req.body || {});
  if (cid === req.user.complejo_id) throw new HttpError(400, 'No podés modificar la cuenta de administración');
  const c = await db.get('SELECT * FROM complejos WHERE id = ?', [cid]);
  if (!c) throw new HttpError(404, 'Complejo no encontrado');
  const desde = d.suscripcion_desde !== undefined ? d.suscripcion_desde : c.suscripcion_desde;
  const vence = d.suscripcion_vence !== undefined ? d.suscripcion_vence : c.suscripcion_vence;
  if (desde && vence && vence < desde) throw new HttpError(400, 'El vencimiento de la suscripción tiene que ser después del inicio');
  const sets = [], p = [];
  if (d.activo !== undefined) { sets.push('activo = ?'); p.push(d.activo ? 1 : 0) }
  if (d.plan !== undefined) { sets.push('plan = ?'); p.push(d.plan) }
  if (d.suscripcion_desde !== undefined) { sets.push('suscripcion_desde = ?'); p.push(d.suscripcion_desde) }
  if (d.suscripcion_vence !== undefined) { sets.push('suscripcion_vence = ?'); p.push(d.suscripcion_vence) }
  if (sets.length) await db.run(`UPDATE complejos SET ${sets.join(', ')} WHERE id = ?`, [...p, cid]);
  res.json({ ok: true });
}));


// ------------------------------------------------------------------ mantenimiento
async function mantenimiento() {
  await liberarVencidas();
  const hoy = L.ahoraArg().fecha;
  await db.run('UPDATE fijos SET pausa_desde = NULL, pausa_hasta = NULL WHERE pausa_hasta IS NOT NULL AND pausa_hasta < ?', [hoy]); // pausa terminada: vuelve sola
  const hasta = L.sumarDias(hoy, SEMANAS_FIJOS * 7);
  for (const f of await db.all('SELECT f.* FROM fijos f JOIN complejos c ON c.id = f.complejo_id WHERE f.activo = 1 AND c.activo = 1')) {
    const c = await db.get('SELECT * FROM complejos WHERE id = ?', [f.complejo_id]);
    await generarFijo(f, c, hasta);
  }
}

// ------------------------------------------------------------------ errores
app.use((req, res) => res.status(404).json({ error: 'No encontrado' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error('[ERROR]', req.method, req.path, err);
  res.status(500).json({ error: 'Error en el servidor' });
});

if (require.main === module) {
  db.listo.then(() => {
    app.listen(PORT, () => console.log(`Servidor microapp-canchas en http://localhost:${PORT}`));
    mantenimiento().catch(e => console.error('[Mantenimiento]', e));
    setInterval(() => liberarVencidas().catch(() => {}), 60000);
    setInterval(() => mantenimiento().catch(e => console.error('[Mantenimiento]', e)), 6 * 3600000);
  });
}
module.exports = { app, mantenimiento, aplicarPago };
