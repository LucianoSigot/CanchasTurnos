import { Link } from 'react-router-dom';
// Piezas visuales compartidas: logo, pelota, mini cancha, formato de plata y fechas.
export const $ = (n) => '$' + Math.round(Number(n || 0)).toLocaleString('es-AR');
export const DEPORTE = { padel: 'Pádel', futbol5: 'Fútbol 5', tenis: 'Tenis' };
export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const fechaLarga = (f) => { const t = new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }); return t[0].toUpperCase() + t.slice(1) };
export const sumarDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) };
export const hoyAR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());

export function Pelota({ className = 'w-6 h-6' }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#e1fb4b" />
      <path d="M3.5 9.5c6 1.5 9.5 6.5 9 13.5M28.5 22.5c-6-1.5-9.5-6.5-9-13.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
// el logo siempre lleva al inicio (/)
export function Logo({ claro = false }) {
  return (
    <Link to="/" aria-label="CanchasPro, ir al inicio" className="flex items-center gap-2">
      <Pelota className="w-8 h-8" />
      <span className={`font-display text-2xl font-extrabold uppercase italic tracking-tight ${claro ? 'text-white' : 'text-cancha-800'}`}>Canchas<span className={claro ? 'text-pelota-400' : 'text-cancha-500'}>Pro</span></span>
    </Link>
  );
}
// cancha de pádel vista desde arriba (decoración)
export function CanchaMini({ className = '', techada }) {
  return (
    <svg viewBox="0 0 100 60" className={className} aria-hidden="true">
      <rect x="1" y="1" width="98" height="58" rx="4" fill="#2867c7" />
      <rect x="6" y="6" width="88" height="48" fill="none" stroke="#fff" strokeWidth="1.6" />
      <line x1="50" y1="3" x2="50" y2="57" stroke="#fff" strokeWidth="2.4" />
      <line x1="22" y1="6" x2="22" y2="54" stroke="#fff" strokeWidth="1.2" />
      <line x1="78" y1="6" x2="78" y2="54" stroke="#fff" strokeWidth="1.2" />
      <line x1="22" y1="30" x2="78" y2="30" stroke="#fff" strokeWidth="1.2" />
      {techada ? <path d="M1 12 L50 1 L99 12" fill="none" stroke="#e1fb4b" strokeWidth="2" /> : null}
    </svg>
  );
}
// carga: esqueleto con la forma del contenido; la pelotita rebota mientras tanto
export function Cargando({ texto = 'Cargando…' }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto w-full max-w-3xl space-y-4 px-4 py-10">
      <p className="flex items-center justify-center gap-2 font-display text-lg uppercase text-cancha-500"><Pelota className="w-5 h-5 animate-bounce" />{texto.replace(/…$/, '')}…</p>
      <div className="esqueleto h-9 w-2/3" /><div className="esqueleto h-4 w-1/2" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="esqueleto h-16" style={{ animationDelay: `${i * 60}ms` }} />)}</div>
    </div>
  );
}
