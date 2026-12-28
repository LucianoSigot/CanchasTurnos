// Cliente de la API (cookies httpOnly para la sesión del panel)
// VITE_API_URL vacío = mismo dominio (Vercel: la página y el backend comparten dominio)
const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3040') + '/api';
export async function api(ruta, { method = 'GET', body } = {}) {
  const r = await fetch(BASE + ruta, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Error de conexión'); e.status = r.status; throw e }
  return data;
}
export const get = (r) => api(r);
export const post = (r, body = {}) => api(r, { method: 'POST', body });
export const patch = (r, body) => api(r, { method: 'PATCH', body });
export const put = (r, body) => api(r, { method: 'PUT', body });
export const del = (r) => api(r, { method: 'DELETE' });
