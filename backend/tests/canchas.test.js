// Tests de reservas de canchas. Base temporal + simulador de Mercado Pago propio (puerto aleatorio).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canchas-test-'));
const MP_PORT = 3500 + Math.floor(Math.random() * 400);
Object.assign(process.env, { DB_PATH: path.join(tmp, 't.db'), JWT_SECRET: 'z'.repeat(40), APP_KEY: Buffer.alloc(32, 9).toString('base64'),
  NODE_ENV: 'test', RESERVAS_POR_HORA: '1000', MP_API_BASE: `http://localhost:${MP_PORT}` });
const bcrypt = require('bcryptjs');
const db = require('../db');
const L = require('../logica');
const { app, mantenimiento } = require('../server');

let server, base, mock;
const jar = {};
async function req(method, url, { body, as } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (as && jar[as]) headers.Cookie = jar[as];
  const r = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc && as) jar[as] = sc.split(';')[0];
  let data = null; try { data = await r.json() } catch {}
  return { status: r.status, data };
}
const login = (as, email, password = 'Clave-2026') => req('POST', '/api/login', { body: { email, password }, as });
const hoy = L.ahoraArg().fecha;
const proxDia = (finde) => { for (let i = 2; i < 10; i++) { const f = L.sumarDias(hoy, i); if (L.esFinde(f) === finde) return f } };
const SEMANA = proxDia(false), FINDE = proxDia(true);
const S = {};

before(async () => {
  mock = spawn(process.execPath, [path.join(__dirname, 'mp-mock.mjs')], { env: { ...process.env, MP_MOCK_PORT: String(MP_PORT) }, stdio: 'ignore' });
  await db.listo;
  const sa = await db.get("SELECT id FROM complejos WHERE slug = 'saas-admin'");
  await db.run("INSERT INTO usuarios (complejo_id, email, password_hash, rol) VALUES (?, 'sa@t.com', ?, 'SUPERADMIN')", [sa.id, await bcrypt.hash('Clave-2026', 10)]);
  server = app.listen(0); await new Promise(r => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
  await login('sa', 'sa@t.com');
  for (let i = 0; i < 30; i++) { try { await fetch(`http://localhost:${MP_PORT}/x`); break } catch { await new Promise(r => setTimeout(r, 100)) } }
});
after(() => { server.close(); mock.kill(); fs.rmSync(tmp, { recursive: true, force: true }) });

test('superadmin da de alta clubes con canchas, tarifas y productos de arranque', async () => {
  for (const [k, slug, plan] of [['A', 'club-a', 'club'], ['B', 'club-b', 'basico']]) {
    const r = await req('POST', '/api/admin/complejos', { as: 'sa', body: { nombre: `Club ${k}`, slug, plan, email: `${k}@t.com`, password: 'Clave-2026' } });
    assert.equal(r.status, 200, JSON.stringify(r.data)); S[k] = r.data.id;
    await login(k, `${k}@t.com`);
  }
  assert.equal((await req('POST', '/api/admin/complejos', { as: 'sa', body: { nombre: 'X', slug: 'club-a', email: 'x@t.com', password: 'Clave-2026' } })).status, 400);
  const info = await req('GET', '/api/complejo/club-a');
  assert.equal(info.data.canchas.length, 2);
  assert.deepEqual(info.data.extras.map(e => e.nombre).sort(), ['Alquiler de paleta', 'Tubo de pelotas']);
  S.c1 = info.data.canchas[0].id; S.c2 = info.data.canchas[1].id; S.paleta = info.data.extras.find(e => e.nombre === 'Alquiler de paleta').id;
  assert.equal(info.data.pago_online, false);
});

test('precios por franja: más caro de noche y el finde', async () => {
  const sem = (await req('GET', `/api/complejo/club-a/disponibilidad?fecha=${SEMANA}`)).data.canchas[0].turnos;
  assert.equal(sem.find(t => t.hora === '09:30').precio, 20000);
  assert.equal(sem.find(t => t.hora === '18:30').precio, 28000);
  assert.equal(sem.at(-1).hora, '21:30'); // 08:00 a 24:00 en turnos de 90' (el último arranca 21:30 y termina 23:00)
  const fin = (await req('GET', `/api/complejo/club-a/disponibilidad?fecha=${FINDE}`)).data.canchas[0].turnos;
  assert.ok(fin.every(t => t.precio === 26000));
  // tarifa especial para la cancha 1 y franja superpuesta rechazada
  assert.equal((await req('POST', '/api/admin/tarifas', { as: 'A', body: { cancha_id: S.c1, dias: 'semana', desde: '18:00', hasta: '24:00', precio: 32000 } })).status, 200);
  assert.equal((await req('POST', '/api/admin/tarifas', { as: 'A', body: { dias: 'semana', desde: '17:00', hasta: '20:00', precio: 1 } })).status, 409);
  const sem2 = (await req('GET', `/api/complejo/club-a/disponibilidad?fecha=${SEMANA}`)).data.canchas;
  assert.equal(sem2[0].turnos.find(t => t.hora === '18:30').precio, 32000);
  assert.equal(sem2[1].turnos.find(t => t.hora === '18:30').precio, 28000);
});

test('reserva sin seña → confirmada; el mismo turno no se puede reservar dos veces', async () => {
  const body = { cancha_id: S.c2, fecha: SEMANA, hora: '20:00', nombre: 'Juan Pérez', telefono: '2657111222' };
  const r = await req('POST', '/api/complejo/club-a/reservar', { body });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.estado, 'confirmada');
  assert.equal((await req('POST', '/api/complejo/club-a/reservar', { body: { ...body, telefono: '2657999999' } })).status, 409);
  const t = (await req('GET', `/api/complejo/club-a/disponibilidad?fecha=${SEMANA}`)).data.canchas[1].turnos.find(x => x.hora === '20:00');
  assert.equal(t.libre, false);
  assert.equal((await req('POST', '/api/complejo/club-a/reservar', { body: { ...body, hora: '20:15' } })).status, 400);  // fuera de la grilla
  assert.equal((await req('POST', '/api/complejo/club-a/reservar', { body: { ...body, cancha_id: 999999 } })).status, 404);
  assert.equal((await req('POST', '/api/complejo/club-a/reservar', { body: { ...body, hora: '21:30', fecha: L.sumarDias(hoy, 30) } })).status, 400);
  assert.equal((await req('POST', '/api/complejo/club-a/reservar', { body: { ...body, hora: '21:30', nombre: '<script>x</script>' } })).status, 400);
});

test('token de Mercado Pago: se valida, se guarda cifrado y nunca se devuelve', async () => {
  assert.equal((await req('PATCH', '/api/admin/complejo', { as: 'A', body: { mp_token: 'cualquier-cosa' } })).status, 400);
  assert.equal((await req('PATCH', '/api/admin/complejo', { as: 'A', body: { mp_token: 'TEST-club-a-123', sena_pct: 30 } })).status, 200);
  const fila = await db.get('SELECT mp_token FROM complejos WHERE id = ?', [S.A]);
  assert.ok(fila.mp_token.startsWith('v1:') && !fila.mp_token.includes('TEST-club-a'));
  const cfg = await req('GET', '/api/admin/config', { as: 'A' });
  assert.equal(cfg.data.complejo.mp_configurado, true);
  assert.ok(!JSON.stringify(cfg.data).includes('TEST-club-a'));
  assert.equal((await req('GET', '/api/complejo/club-a')).data.pago_online, true);
});

async function pagarEnMock(pagoUrl, accion = 'pagar') {
  const r = await fetch(pagoUrl.replace(/\/?$/, '/' + accion), { method: 'POST', redirect: 'manual' });
  return new URL(r.headers.get('location')).searchParams.get('payment_id');
}

test('reserva con seña: queda retenida, se paga en MP y se confirma (idempotente)', async () => {
  const r = await req('POST', '/api/complejo/club-a/reservar', { body: { cancha_id: S.c1, fecha: SEMANA, hora: '18:30', nombre: 'Ana Gómez', telefono: '2657333444', extras: [{ producto_id: S.paleta, cantidad: 2 }] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.estado, 'pendiente_pago');
  assert.equal(r.data.sena, L.senaDe(32000 + 2 * 3000, 30)); // cancha 1 de noche + 2 paletas
  S.tokAna = r.data.token;
  // mientras paga, el turno no está libre
  assert.equal((await req('GET', `/api/complejo/club-a/disponibilidad?fecha=${SEMANA}`)).data.canchas[0].turnos.find(t => t.hora === '18:30').libre, false);
  const pid = await pagarEnMock(r.data.pago_url);
  await new Promise(ok => setTimeout(ok, 300)); // el webhook llega solo
  let v = await req('POST', `/api/reserva/${S.tokAna}/verificar`, { body: { payment_id: pid } });
  assert.equal(v.data.estado, 'confirmada');
  assert.equal(v.data.cobrado, r.data.sena);
  // repetir webhook/verificación no cobra dos veces
  await fetch(`${base}/api/mp/webhook/${S.A}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'payment', data: { id: pid } }) });
  v = await req('POST', `/api/reserva/${S.tokAna}/verificar`, { body: { payment_id: pid } });
  assert.equal(v.data.cobrado, r.data.sena);
});

test('fraude: pagos rechazados, de menor monto, de otra reserva o de otro club NO confirman', async () => {
  const mk = async (hora) => (await req('POST', '/api/complejo/club-a/reservar', { body: { cancha_id: S.c2, fecha: SEMANA, hora, nombre: 'Tito Puente', telefono: '2657555666' } })).data;
  const r = await mk('09:30');
  const rechazado = await pagarEnMock(r.pago_url, 'rechazar');
  assert.equal((await req('POST', `/api/reserva/${r.token}/verificar`, { body: { payment_id: rechazado } })).data.estado, 'pendiente_pago');
  const crear = (b) => fetch(`http://localhost:${MP_PORT}/_test/pago`, { method: 'POST', body: JSON.stringify(b) }).then(x => x.json()).then(x => x.id);
  const rid = (await db.get('SELECT id FROM reservas WHERE token = ?', [r.token])).id;
  const barato = await crear({ external_reference: `r:${rid}`, monto: 1, token: 'TEST-club-a-123' });
  const otraRef = await crear({ external_reference: 'r:1', monto: 999999, token: 'TEST-club-a-123' });
  const otroClub = await crear({ external_reference: `r:${rid}`, monto: 999999, token: 'TEST-otro-club' });
  for (const pid of [barato, otraRef, otroClub, '123456789'])
    assert.equal((await req('POST', `/api/reserva/${r.token}/verificar`, { body: { payment_id: pid } })).data.estado, 'pendiente_pago', pid);
  assert.equal((await req('POST', `/api/reserva/${r.token}/verificar`, { body: { payment_id: '1; DROP TABLE' } })).status, 400);
  S.tokTito = r.token;
});

test('la seña no pagada a tiempo libera el turno', async () => {
  await db.run("UPDATE reservas SET expira_at = '2000-01-01T00:00:00.000Z' WHERE token = ?", [S.tokTito]);
  const v = await req('GET', `/api/reserva/${S.tokTito}`);
  assert.equal(v.data.estado, 'cancelada');
  assert.equal((await req('GET', `/api/complejo/club-a/disponibilidad?fecha=${SEMANA}`)).data.canchas[1].turnos.find(t => t.hora === '09:30').libre, true);
});

test('cancelación del jugador: respeta las horas mínimas y la seña se devuelve SOLA por Mercado Pago', async () => {
  await req('PATCH', '/api/admin/complejo', { as: 'A', body: { cancelacion_horas: 168 } });
  assert.equal((await req('POST', `/api/reserva/${S.tokAna}/cancelar`)).status, 409);
  await req('PATCH', '/api/admin/complejo', { as: 'A', body: { cancelacion_horas: 12 } });
  const c = await req('POST', `/api/reserva/${S.tokAna}/cancelar`);
  assert.equal(c.data.estado, 'cancelada');
  assert.equal(c.data.sena_devuelta, true);
  assert.equal(c.data.cobrado, 0);
  const g = await req('GET', `/api/admin/grilla?fecha=${SEMANA}`, { as: 'A' });
  assert.ok(!g.data.devoluciones.some(d => d.nombre === 'Ana Gómez'), 'ya devuelta: no queda pendiente');
  const ca = g.data.canceladas.find(x => x.nombre === 'Ana Gómez');
  assert.equal(ca.quien, 'jugador'); assert.equal(ca.sena, 'devuelta_mp'); assert.ok(ca.monto > 0);
  const pago = await (await fetch(`http://localhost:${MP_PORT}/v1/payments/${(await db.get('SELECT mp_payment_id p FROM reservas WHERE token = ?', [S.tokAna])).p}`, { headers: { Authorization: 'Bearer TEST-club-a-123' } })).json();
  assert.equal(pago.status, 'refunded');
});

test('el club cancela con seña: se devuelve sola; si MP falla queda pendiente y se puede reintentar', async () => {
  const mpSaldo = (on) => fetch(`http://localhost:${MP_PORT}/_test/sin-saldo`, { method: 'POST', body: JSON.stringify({ on }) });
  const reservarYPagar = async (hora, nombre) => {
    const r = (await req('POST', '/api/complejo/club-a/reservar', { body: { cancha_id: S.c2, fecha: SEMANA, hora, nombre, telefono: '2657888999' } })).data;
    const pid = await pagarEnMock(r.pago_url);
    await req('POST', `/api/reserva/${r.token}/verificar`, { body: { payment_id: pid } });
    return (await db.get('SELECT id FROM reservas WHERE token = ?', [r.token])).id;
  };
  // 1) devolución OK
  const id1 = await reservarYPagar('11:00', 'Uno Devuelto');
  const c1 = await req('PATCH', `/api/admin/reservas/${id1}`, { as: 'A', body: { estado: 'cancelada' } });
  assert.equal(c1.data.devolucion.devuelta, true);
  assert.equal((await db.get('SELECT requiere_devolucion r, cobrado FROM reservas WHERE id = ?', [id1])).r, 0);
  // 2) MP sin saldo → queda en "Señas para devolver" con opción de reintentar
  const id2 = await reservarYPagar('12:30', 'Dos Pendiente');
  await mpSaldo(true);
  const c2 = await req('PATCH', `/api/admin/reservas/${id2}`, { as: 'A', body: { estado: 'cancelada' } });
  assert.equal(c2.data.devolucion.devuelta, false);
  assert.match(c2.data.devolucion.motivo, /saldo/);
  let g = await req('GET', `/api/admin/grilla?fecha=${SEMANA}`, { as: 'A' });
  assert.equal(g.data.devoluciones.find(d => d.nombre === 'Dos Pendiente')?.por_mp, 1);
  const pend = g.data.canceladas.find(x => x.nombre === 'Dos Pendiente');
  assert.equal(pend.quien, 'club'); assert.equal(pend.sena, 'falta_devolver'); assert.ok(pend.monto > 0);
  assert.equal(g.data.canceladas.find(x => x.nombre === 'Uno Devuelto').sena, 'devuelta_mp');
  assert.ok(!g.data.canceladas.some(x => x.nombre === 'Tito Puente'), 'las señas vencidas sin pagar no se listan');
  assert.equal((await req('POST', `/api/admin/reservas/${id2}/devolver-mp`, { as: 'A' })).status, 409);
  await mpSaldo(false);
  assert.equal((await req('POST', `/api/admin/reservas/${id2}/devolver-mp`, { as: 'A' })).data.devuelta, true);
  g = await req('GET', `/api/admin/grilla?fecha=${SEMANA}`, { as: 'A' });
  assert.ok(!g.data.devoluciones.some(d => d.nombre === 'Dos Pendiente'));
  assert.equal((await req('POST', `/api/admin/reservas/${id2}/devolver-mp`, { as: 'A' })).status, 409, 'no se devuelve dos veces');
  // otro club no puede pedir devoluciones de este
  assert.equal((await req('POST', `/api/admin/reservas/${id2}/devolver-mp`, { as: 'B' })).status, 404);
});

test('pagó tarde y el turno ya lo tomó otro: la seña se devuelve sola', async () => {
  const r = (await req('POST', '/api/complejo/club-a/reservar', { body: { cancha_id: S.c2, fecha: SEMANA, hora: '14:00', nombre: 'Lento Pagador', telefono: '2657111000' } })).data;
  await db.run("UPDATE reservas SET expira_at = '2000-01-01T00:00:00.000Z' WHERE token = ?", [r.token]);
  await req('GET', `/api/reserva/${r.token}`); // se libera
  const otro = await req('POST', '/api/complejo/club-a/reservar', { body: { cancha_id: S.c2, fecha: SEMANA, hora: '14:00', nombre: 'Rápido', telefono: '2657111001' } });
  assert.equal(otro.status, 200);
  const pid = await pagarEnMock(r.pago_url);
  const v = await req('POST', `/api/reserva/${r.token}/verificar`, { body: { payment_id: pid } });
  assert.equal(v.data.estado, 'cancelada');
  assert.equal(v.data.sena_devuelta, true);
});

test('turnos fijos: genera 8 semanas, avisa choques y se dan de baja', async () => {
  const dia = L.diaSemana(SEMANA);
  const f = await req('POST', '/api/admin/fijos', { as: 'A', body: { cancha_id: S.c2, dia_semana: dia, hora: '20:00', nombre: 'Los Martes', telefono: '2657000111' } });
  assert.equal(f.status, 200, JSON.stringify(f.data));
  assert.ok(f.data.choques.includes(SEMANA), 'debía avisar que Juan ya tenía ese turno');
  assert.ok(f.data.creados >= 7);
  const n = await db.get("SELECT COUNT(*) n FROM reservas WHERE fijo_id = ? AND estado = 'confirmada'", [f.data.id]);
  assert.equal(n.n, f.data.creados);
  assert.equal((await req('DELETE', `/api/admin/fijos/${f.data.id}`, { as: 'A' })).status, 200);
  assert.equal((await db.get("SELECT COUNT(*) n FROM reservas WHERE fijo_id = ? AND estado = 'confirmada'", [f.data.id])).n, 0);
});

test('mostrador: reserva manual, bebidas y cobro total → caja por cancha', async () => {
  const m = await req('POST', '/api/admin/reservas', { as: 'A', body: { cancha_id: S.c1, fecha: hoy, hora: '21:30', nombre: 'Mostrador Uno' } });
  if (m.status === 409 || m.status === 400) return; // si ya pasó la hora del último turno de hoy
  assert.equal(m.status, 200, JSON.stringify(m.data));
  const cfg = (await req('GET', '/api/admin/config', { as: 'A' })).data;
  const agua = cfg.productos.find(p => p.nombre === 'Agua 500ml');
  assert.equal((await req('POST', '/api/admin/ventas', { as: 'A', body: { producto_id: agua.id, cantidad: 3, reserva_id: m.data.id } })).status, 200);
  assert.equal((await req('POST', `/api/admin/reservas/${m.data.id}/cobrar`, { as: 'A' })).status, 200);
  const r = await db.get('SELECT * FROM reservas WHERE id = ?', [m.data.id]);
  assert.equal(r.estado, 'jugada'); assert.equal(r.cobrado, r.precio + 3 * 1500);
  // venta de mostrador sin reserva
  await req('POST', '/api/admin/ventas', { as: 'A', body: { producto_id: agua.id, cantidad: 2 } });
  const caja = (await req('GET', `/api/admin/caja?desde=${hoy}&hasta=${hoy}`, { as: 'A' })).data;
  const c1 = caja.porCancha.find(k => k.id === S.c1);
  assert.equal(c1.cancha, r.precio);
  assert.equal(caja.extras.find(e => e.descripcion === 'Agua 500ml').cantidad, 5);
  assert.equal(caja.total, caja.total_canchas + caja.total_extras);
});

test('aislamiento entre clubes y permisos', async () => {
  const rA = await db.get('SELECT id FROM reservas WHERE complejo_id = ? LIMIT 1', [S.A]);
  assert.equal((await req('PATCH', `/api/admin/reservas/${rA.id}`, { as: 'B', body: { estado: 'cancelada' } })).status, 404);
  assert.equal((await req('POST', `/api/admin/reservas/${rA.id}/cobrar`, { as: 'B' })).status, 404);
  assert.equal((await req('PUT', `/api/admin/canchas/${S.c1}`, { as: 'B', body: { nombre: 'Hack', deporte: 'padel' } })).status, 404);
  assert.equal((await req('POST', '/api/admin/fijos', { as: 'B', body: { cancha_id: S.c1, dia_semana: 1, hora: '20:00', nombre: 'Hack' } })).status, 404);
  assert.equal((await req('POST', '/api/admin/tarifas', { as: 'B', body: { cancha_id: S.c1, dias: 'finde', desde: '08:00', hasta: '09:00', precio: 1 } })).status, 404);
  const g = await req('GET', `/api/admin/grilla?fecha=${SEMANA}`, { as: 'B' });
  assert.ok(g.data.reservas.every(r => r.nombre !== 'Juan Pérez'));
  assert.equal((await req('GET', '/api/admin/complejos', { as: 'A' })).status, 403);
  assert.equal((await req('GET', `/api/admin/grilla?fecha=${SEMANA}`)).status, 401);
  // el webhook de otro club no puede confirmar reservas del club A
  const pid = await fetch(`http://localhost:${MP_PORT}/_test/pago`, { method: 'POST', body: JSON.stringify({ external_reference: 'r:1', monto: 1e6, token: 'x' }) }).then(x => x.json()).then(x => x.id);
  assert.equal((await fetch(`${base}/api/mp/webhook/${S.B}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { id: pid } }) })).status, 200);
});

test('límite del plan y suspensión', async () => {
  assert.equal((await req('POST', '/api/admin/canchas', { as: 'B', body: { nombre: 'Tercera', deporte: 'padel' } })).status, 403);
  assert.equal((await req('PATCH', `/api/admin/complejos/${S.B}`, { as: 'sa', body: { activo: false } })).status, 200);
  assert.equal((await req('GET', '/api/complejo/club-b')).status, 404);
  assert.equal((await login('B2', 'B@t.com')).status, 403);
  assert.equal((await req('GET', '/api/admin/config', { as: 'B' })).status, 403);
});

test('turnos fijos: no se pueden dar dos en la misma cancha, mismo día y horario', async () => {
  const dia = L.diaSemana(SEMANA);
  const uno = await req('POST', '/api/admin/fijos', { as: 'A', body: { cancha_id: S.c1, dia_semana: dia, hora: '17:00', nombre: 'Fijo Uno', telefono: '2657000222' } });
  assert.equal(uno.status, 200, JSON.stringify(uno.data));
  S.fijoUno = uno.data.id;
  const choque = await req('POST', '/api/admin/fijos', { as: 'A', body: { cancha_id: S.c1, dia_semana: dia, hora: '17:00', nombre: 'Fijo Dos' } });
  assert.equal(choque.status, 409);
  assert.match(choque.data.error, /Fijo Uno/);
  // misma hora en otra cancha: permitido
  const otraCancha = await req('POST', '/api/admin/fijos', { as: 'A', body: { cancha_id: S.c2, dia_semana: dia, hora: '17:00', nombre: 'Fijo Otra Cancha' } });
  assert.equal(otraCancha.status, 200, JSON.stringify(otraCancha.data));
  await req('DELETE', `/api/admin/fijos/${otraCancha.data.id}`, { as: 'A' });
});

test('turnos fijos: pausa por fechas, no se reagendan mientras dura y se reanudan a mano', async () => {
  const desde = SEMANA, hasta = L.sumarDias(SEMANA, 7); // dos ocurrencias del fijo
  const enRango = () => db.get("SELECT COUNT(*) n FROM reservas WHERE fijo_id = ? AND estado = 'confirmada' AND fecha BETWEEN ? AND ?", [S.fijoUno, desde, hasta]);
  assert.ok((await enRango()).n >= 2);
  const p = await req('PATCH', `/api/admin/fijos/${S.fijoUno}/pausa`, { as: 'A', body: { desde, hasta } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  assert.equal(p.data.liberados, 2);
  assert.equal((await enRango()).n, 0);
  // el mantenimiento diario no los vuelve a crear mientras dura la pausa
  await mantenimiento();
  assert.equal((await enRango()).n, 0);
  // pausa fuera de rango de fechas: rechazada
  assert.equal((await req('PATCH', `/api/admin/fijos/${S.fijoUno}/pausa`, { as: 'A', body: { desde, hasta: L.sumarDias(desde, -1) } })).status, 400);
  // la grilla no muestra las cancelaciones por pausa como "canceladas"
  const g = await req('GET', `/api/admin/grilla?fecha=${SEMANA}`, { as: 'A' });
  assert.ok(g.data.canceladas.every(x => x.nombre !== 'Fijo Uno'));
  // reanudar a mano: vuelve a agendar las fechas pausadas
  const r = await req('POST', `/api/admin/fijos/${S.fijoUno}/reanudar`, { as: 'A' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await enRango()).n, 2);
  const f = await db.get('SELECT pausa_desde, pausa_hasta FROM fijos WHERE id = ?', [S.fijoUno]);
  assert.equal(f.pausa_desde, null); assert.equal(f.pausa_hasta, null);
});

test('turnos fijos: la pausa vencida se levanta sola en el mantenimiento', async () => {
  const ayer = L.sumarDias(hoy, -1);
  await db.run('UPDATE fijos SET pausa_desde = ?, pausa_hasta = ? WHERE id = ?', [ayer, ayer, S.fijoUno]);
  await mantenimiento();
  const f = await db.get('SELECT pausa_desde, pausa_hasta FROM fijos WHERE id = ?', [S.fijoUno]);
  assert.equal(f.pausa_hasta, null);
  await req('DELETE', `/api/admin/fijos/${S.fijoUno}`, { as: 'A' });
});

test('suscripción por club: el SuperAdmin ve y edita las fechas; por defecto 30 días', async () => {
  const clubs = (await req('GET', '/api/admin/complejos', { as: 'sa' })).data;
  const a = clubs.find(c => c.slug === 'club-a');
  assert.ok(a.suscripcion_desde && a.suscripcion_vence, 'los clubes nuevos nacen con fechas');
  assert.equal(a.suscripcion_vence, L.sumarDias(a.suscripcion_desde, 30));
  const ok = await req('PATCH', `/api/admin/complejos/${S.A}`, { as: 'sa', body: { suscripcion_desde: '2026-01-01', suscripcion_vence: '2026-12-31' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const a2 = (await req('GET', '/api/admin/complejos', { as: 'sa' })).data.find(c => c.slug === 'club-a');
  assert.equal(a2.suscripcion_desde, '2026-01-01'); assert.equal(a2.suscripcion_vence, '2026-12-31');
  assert.equal((await req('GET', '/api/admin/config', { as: 'A' })).data.complejo.suscripcion_vence, '2026-12-31');
  // vencimiento antes del inicio: rechazado; vacío = sin fecha
  assert.equal((await req('PATCH', `/api/admin/complejos/${S.A}`, { as: 'sa', body: { suscripcion_vence: '2025-06-01' } })).status, 400);
  assert.equal((await req('PATCH', `/api/admin/complejos/${S.A}`, { as: 'sa', body: { suscripcion_vence: '' } })).status, 200);
  const a3 = (await req('GET', '/api/admin/complejos', { as: 'sa' })).data.find(c => c.slug === 'club-a');
  assert.equal(a3.suscripcion_vence, null);
  // el dueño no puede tocar las fechas
  assert.equal((await req('PATCH', `/api/admin/complejos/${S.A}`, { as: 'A', body: { suscripcion_vence: '2030-01-01' } })).status, 403);
});
