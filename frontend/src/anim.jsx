// Animaciones livianas, sin librerías. Todas se apagan si el usuario pidió "reducir movimiento" en su sistema.
import { useEffect, useRef, useState } from 'react';

export const sinMovimiento = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return true } };

// Muestra con un fade-up los elementos con clase "revelar" cuando entran en pantalla.
// Si no hay IntersectionObserver o se pidió reducir movimiento, todo queda visible desde el principio.
export function useRevelar() {
  useEffect(() => {
    if (sinMovimiento() || !('IntersectionObserver' in window)) return;
    const root = document.documentElement;
    const io = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target) } }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.revelar').forEach(el => io.observe(el));
    root.classList.add('anim-listo');
    return () => { io.disconnect(); root.classList.remove('anim-listo') };
  }, []);
}

// Número que "cuenta" hasta su valor. valor: número (con formato opcional) o texto simple tipo "$12500" / "12 turnos".
export function Contar({ valor, formato, desde = 0, ms = 800 }) {
  const texto = String(valor ?? '');
  const m = typeof valor === 'number' ? ['', '', String(valor), ''] : /^(\D*?)(-?\d+(?:\.\d+)?)(\D*)$/.exec(texto);
  const destino = m ? Number(m[2]) : null;
  const dec = m && m[2].includes('.') ? m[2].split('.')[1].length : 0;
  const [actual, setActual] = useState(() => (sinMovimiento() ? destino : desde));
  const previo = useRef(desde);
  useEffect(() => {
    if (destino === null) return;
    if (sinMovimiento()) { setActual(destino); previo.current = destino; return }
    const desde = previo.current, t0 = performance.now(); let raf;
    const paso = (t) => { const p = Math.min((t - t0) / ms, 1); setActual(desde + (destino - desde) * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(paso) };
    raf = requestAnimationFrame(paso);
    return () => { cancelAnimationFrame(raf); previo.current = destino };
  }, [destino, ms]);
  if (destino === null) return texto;
  const n = Number((actual ?? destino).toFixed(dec));
  return formato ? formato(n) : `${m[1]}${n.toFixed(dec)}${m[3]}`;
}

// Lluvia corta de papelitos (para celebrar una reserva). Se desmonta sola.
const COLORES = ['var(--confeti-1, #f59e0b)', 'var(--confeti-2, #ec4899)', 'var(--confeti-3, #22c55e)', 'var(--confeti-4, #3b82f6)', 'var(--confeti-5, #a855f7)'];
export function Confeti({ cantidad = 34 }) {
  const [vivo, setVivo] = useState(!sinMovimiento());
  useEffect(() => { const t = setTimeout(() => setVivo(false), 3200); return () => clearTimeout(t) }, []);
  const piezas = useRef(Array.from({ length: cantidad }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.5, dur: 1.8 + Math.random() * 1.2, rot: Math.random() * 360,
    dx: (Math.random() - 0.5) * 160, w: 6 + Math.random() * 6, color: COLORES[i % COLORES.length], redondo: i % 3 === 0,
  }))).current;
  if (!vivo) return null;
  return (
    <div aria-hidden="true" className="confeti">
      {piezas.map((p, i) => <span key={i} style={{ left: `${p.left}%`, width: p.w, height: p.redondo ? p.w : p.w * 0.45, background: p.color, borderRadius: p.redondo ? '50%' : 2,
        animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, '--rot': `${p.rot}deg`, '--dx': `${p.dx}px` }} />)}
    </div>
  );
}

// Anima un elemento una vez (Web Animations API), salvo que se pida reducir movimiento.
export const animar = (el, frames, opts) => { if (el && el.animate && !sinMovimiento()) el.animate(frames, { duration: 700, easing: 'cubic-bezier(.2,.7,.2,1)', ...opts }) };
