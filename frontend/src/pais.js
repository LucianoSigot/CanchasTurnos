// País del visitante, según la zona horaria y el idioma del navegador (sin servicios externos).
// No es infalible (VPN, compu configurada en otro idioma): por eso la landing deja cambiar Pesos/USD a mano.
const zona = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' } };
const region = () => {
  try { for (const l of navigator.languages || [navigator.language]) { const r = new Intl.Locale(l).maximize().region; if (r && /-/.test(l)) return r } } catch {}
  return '';
};

export const esArgentina = () => zona().startsWith('America/Argentina') || region() === 'AR';

// Nombre del país para el mensaje de WhatsApp ("México", "España"...). Si no se puede saber, la ciudad de la zona horaria.
export const nombrePais = () => {
  const r = region();
  if (r && r !== 'AR') { try { return new Intl.DisplayNames(['es'], { type: 'region' }).of(r) } catch {} }
  const z = zona(); return z.includes('/') ? z.split('/').pop().replace(/_/g, ' ') : 'el exterior';
};

// Texto que se agrega al WhatsApp cuando el visitante elige pagar en dólares
export const lineaDolares = () => ` Escribo desde *${nombrePais()}* y quiero pagar en *dólares por transferencia*.`;
