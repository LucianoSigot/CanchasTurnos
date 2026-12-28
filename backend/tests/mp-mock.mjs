// Simulador LOCAL de Mercado Pago (solo pruebas): crea preferencias, muestra un checkout falso y responde /v1/payments.
// Uso: node tests/mp-mock.mjs   (puerto 3098). En el .env de desarrollo: MP_API_BASE=http://localhost:3098
import http from 'node:http';
const PORT = Number(process.env.MP_MOCK_PORT || 3098);
const prefs = new Map(), pagos = new Map(), devoluciones = new Map();
let sinSaldo = false; // test: simula que el club no tiene saldo para devolver
let seq = Date.now() % 1e9; // ids únicos aunque se reinicie el simulador (la base demo guarda pagos viejos)
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)) };
const leer = (req) => new Promise(ok => { let b = ''; req.on('data', d => b += d); req.on('end', () => ok(b)) });
const token = (req) => (req.headers.authorization || '').replace(/^Bearer /, '');

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'POST' && u.pathname === '/checkout/preferences') {
    if (!token(req)) return json(res, 401, { message: 'invalid token' });
    const body = JSON.parse(await leer(req) || '{}');
    const id = 'pref-' + (++seq);
    prefs.set(id, { ...body, token: token(req) });
    return json(res, 201, { id, init_point: `http://localhost:${PORT}/checkout/${id}` });
  }
  const mc = /^\/checkout\/(pref-\d+)(\/(pagar|rechazar))?$/.exec(u.pathname);
  if (mc) {
    const p = prefs.get(mc[1]);
    if (!p) { res.writeHead(404); return res.end('Preferencia inexistente') }
    if (!mc[3]) {
      const item = p.items[0];
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mercado Pago (simulado)</title>
<body style="font-family:system-ui;background:#ededed;margin:0;display:grid;place-items:center;min-height:100vh">
<div style="background:#fff;padding:32px;border-radius:12px;max-width:380px;width:90%;box-shadow:0 2px 12px #0002">
<div style="color:#009ee3;font-weight:800;font-size:22px">mercado pago <small style="color:#999;font-size:12px">SIMULADO</small></div>
<p style="color:#555">${esc(item.title)}</p><p style="font-size:34px;margin:8px 0"><b>$ ${Number(item.unit_price).toLocaleString('es-AR')}</b></p>
<form method="post" action="/checkout/${mc[1]}/pagar"><button style="width:100%;padding:14px;background:#009ee3;color:#fff;border:0;border-radius:8px;font-size:16px;font-weight:700">Pagar</button></form>
<form method="post" action="/checkout/${mc[1]}/rechazar"><button style="width:100%;margin-top:10px;padding:12px;background:#fff;color:#c00;border:1px solid #ddd;border-radius:8px">Rechazar pago</button></form>
</div></body></html>`);
    }
    const aprobado = mc[3] === 'pagar';
    const pid = String(++seq);
    pagos.set(pid, { id: Number(pid), status: aprobado ? 'approved' : 'rejected', external_reference: p.external_reference, transaction_amount: p.items[0].unit_price, token: p.token });
    if (aprobado && p.notification_url) fetch(p.notification_url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'payment', data: { id: pid } }) }).catch(() => {});
    const vuelta = aprobado ? p.back_urls.success : p.back_urls.failure;
    res.writeHead(302, { Location: `${vuelta}?payment_id=${pid}&status=${aprobado ? 'approved' : 'rejected'}` });
    return res.end();
  }
  const mp = /^\/v1\/payments\/(\d+)$/.exec(u.pathname);
  if (req.method === 'GET' && mp) {
    const p = pagos.get(mp[1]);
    if (!p || p.token !== token(req)) return json(res, 404, { message: 'not found' }); // cada club solo ve sus pagos
    const { token: _, ...pub } = p;
    return json(res, 200, pub);
  }
  // devolución total de un pago (solo el club dueño del pago; idempotente por X-Idempotency-Key)
  const md = /^\/v1\/payments\/(\d+)\/refunds$/.exec(u.pathname);
  if (req.method === 'POST' && md) {
    const p = pagos.get(md[1]);
    if (!p || p.token !== token(req)) return json(res, 404, { message: 'not found' });
    const clave = req.headers['x-idempotency-key'];
    if (!clave) return json(res, 400, { message: 'X-Idempotency-Key requerido' }); // MP real también lo exige
    if (devoluciones.has(clave)) return json(res, 201, devoluciones.get(clave));
    if (sinSaldo) return json(res, 400, { message: 'insufficient_amount' });
    if (p.status !== 'approved') return json(res, 400, { message: 'payment not refundable' });
    p.status = 'refunded';
    const dev = { id: ++seq, payment_id: p.id, amount: p.transaction_amount, status: 'approved' };
    devoluciones.set(clave, dev);
    return json(res, 201, dev);
  }
  if (req.method === 'POST' && u.pathname === '/_test/sin-saldo') { sinSaldo = JSON.parse(await leer(req) || '{}').on === true; return json(res, 200, { sinSaldo }) }
  // test: crear un pago "a mano" (para simular fraude o pagos de otro club)
  if (req.method === 'POST' && u.pathname === '/_test/pago') {
    const b = JSON.parse(await leer(req) || '{}'); const pid = String(++seq);
    pagos.set(pid, { id: Number(pid), status: b.status || 'approved', external_reference: b.external_reference, transaction_amount: b.monto, token: b.token });
    return json(res, 201, { id: pid });
  }
  json(res, 404, { message: 'no' });
}).listen(PORT, () => console.log(`MP simulado en http://localhost:${PORT}`));
