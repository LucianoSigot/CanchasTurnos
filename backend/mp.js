// Seña con Mercado Pago (Checkout Pro). Cada complejo cobra con SU PROPIO Access Token (la plata va directo al club).
// Nunca se confía en lo que manda el navegador ni el webhook: el pago siempre se consulta a la API de MP con el token del club.
const API = () => (process.env.MP_API_BASE || 'https://api.mercadopago.com').replace(/\/$/, '');

async function mpFetch(token, ruta, opts = {}) {
  const r = await fetch(API() + ruta, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(10000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`MP ${r.status}: ${data.message || 'error'}`); e.status = r.status; throw e }
  return data;
}

async function crearPreferencia(token, { reserva, complejo, cancha, frontend, publico }) {
  const pref = await mpFetch(token, '/checkout/preferences', { method: 'POST', body: JSON.stringify({
    items: [{ title: `Seña ${cancha.nombre} · ${complejo.nombre}`, quantity: 1, unit_price: reserva.sena, currency_id: 'ARS' }],
    external_reference: `r:${reserva.id}`,
    back_urls: { success: `${frontend}/reserva/${reserva.token}`, failure: `${frontend}/reserva/${reserva.token}`, pending: `${frontend}/reserva/${reserva.token}` },
    auto_return: 'approved',
    notification_url: `${publico}/api/mp/webhook/${complejo.id}`,
    expires: true, expiration_date_to: new Date(Date.now() + 15 * 60000).toISOString(),
  }) });
  return pref.init_point || pref.sandbox_init_point;
}

const obtenerPago = (token, id) => mpFetch(token, `/v1/payments/${encodeURIComponent(id)}`);

// Devuelve el pago completo a la tarjeta/cuenta del jugador (MP también reintegra su comisión).
// La clave de idempotencia evita devolver dos veces el mismo pago aunque se reintente.
const devolverPago = (token, id) => mpFetch(token, `/v1/payments/${encodeURIComponent(id)}/refunds`, { method: 'POST', body: '{}', headers: { 'X-Idempotency-Key': `devolucion-${id}` } });

module.exports = { crearPreferencia, obtenerPago, devolverPago };
