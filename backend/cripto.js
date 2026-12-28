// Cifrado de datos sensibles (token de Mercado Pago de cada complejo) con AES-256-GCM.
// La clave va en APP_KEY (32 bytes en base64). Generar con:
//   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
// ⚠️ Si se pierde la clave, no se pueden leer los tokens guardados (hay que volver a cargarlos): guardala aparte del servidor (y fuera de los backups de la base).
const crypto = require('crypto');

function cargarClave() {
  const env = process.env.APP_KEY;
  if (env) {
    const k = Buffer.from(env, 'base64');
    if (k.length !== 32) throw new Error('APP_KEY tiene que ser de 32 bytes en base64');
    return k;
  }
  if (process.env.NODE_ENV === 'production') throw new Error('CRITICAL: falta APP_KEY en .env (obligatoria en producción)');
  console.warn('⚠️  Sin APP_KEY: uso una clave derivada de JWT_SECRET (solo para desarrollo).');
  return crypto.createHash('sha256').update('app:' + (process.env.JWT_SECRET || '')).digest();
}
const CLAVE = cargarClave();

// Buffer → Buffer [iv(12) | tag(16) | datos]
function cifrar(buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', CLAVE, iv);
  const datos = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), datos]);
}
function descifrar(buf) {
  const d = crypto.createDecipheriv('aes-256-gcm', CLAVE, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
}
const cifrarTexto = (t) => 'v1:' + cifrar(Buffer.from(String(t), 'utf8')).toString('base64');
const descifrarTexto = (s) => {
  if (!s || !s.startsWith('v1:')) return '';
  try { return descifrar(Buffer.from(s.slice(3), 'base64')).toString('utf8') } catch { return '[no se pudo descifrar]' }
};

module.exports = { cifrar, descifrar, cifrarTexto, descifrarTexto };
