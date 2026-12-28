// Sección alta (scroll) con el canvas 3D fijo (sticky) y los textos encima.
// El scroll de la página se traduce a un progreso 0..1 que mueve la cámara y los objetos.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Logo, Pelota } from '../ui';

const Escena3D = lazy(() => import('./Escena3D'));

// ¿El navegador puede dibujar WebGL?
export function hayWebGL() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))) } catch { return false }
}

const clamp = (v) => Math.min(1, Math.max(0, v));
// opacidad de un panel: aparece en [a, a+f] y se va en [b-f, b]
const visibilidad = (p, a, b, f = 0.045) => Math.min(a < 0 ? 1 : clamp((p - a) / f), b > 1 ? 1 : clamp((b - p) / f));

export default function Experiencia({ funciones }) {
  const seccion = useRef(null);
  const progreso = useRef(0);
  const paneles = useRef([]);
  const pista = useRef(null);
  const [activa, setActiva] = useState(true);

  const PANELES = [
    { a: -1, b: 0.16 },
    { a: 0.2, b: 0.42 },
    { a: 0.46, b: 0.67 },
    { a: 0.72, b: 0.97 },
  ];

  useEffect(() => {
    const el = seccion.current;
    let raf = 0;
    const actualizar = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = clamp(-r.top / (r.height - window.innerHeight));
      progreso.current = p;
      PANELES.forEach(({ a, b }, i) => {
        const n = paneles.current[i]; if (!n) return;
        const v = visibilidad(p, a, b);
        n.style.opacity = v;
        n.style.transform = `translateY(${(1 - v) * 28}px)`;
        n.style.pointerEvents = v > 0.5 ? 'auto' : 'none';
        n.setAttribute('aria-hidden', v < 0.5 ? 'true' : 'false');
      });
      if (pista.current) pista.current.style.opacity = 1 - clamp(p / 0.05);
    };
    const alScroll = () => { if (!raf) raf = requestAnimationFrame(actualizar) };
    actualizar();
    window.addEventListener('scroll', alScroll, { passive: true });
    window.addEventListener('resize', alScroll);
    // cuando la sección sale de pantalla, el canvas deja de dibujar (ahorra batería)
    const io = new IntersectionObserver(([e]) => setActiva(e.isIntersecting), { rootMargin: '100px' });
    io.observe(el);
    return () => { window.removeEventListener('scroll', alScroll); window.removeEventListener('resize', alScroll); io.disconnect(); cancelAnimationFrame(raf) };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const panel = (i) => (el) => (paneles.current[i] = el);
  const base = 'absolute inset-x-0 px-4 transition-none will-change-transform';

  return (
    <section ref={seccion} className="relative bg-cancha-950" style={{ height: '520vh' }}>
      <div className="sticky top-0 h-screen w-full overflow-hidden text-white">
        <div className="absolute inset-0">
          <Suspense fallback={<div className="h-full w-full fondo-cancha" />}>
            <Escena3D progreso={progreso} funciones={funciones} activa={activa} />
          </Suspense>
        </div>
        {/* degradé para que el texto se lea sobre la escena */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-cancha-950/80 via-cancha-950/20 to-transparent md:via-transparent" />

        <nav className="relative z-10 max-w-6xl mx-auto flex items-center justify-between px-4 py-4">
          <Logo claro />
          <div className="flex items-center gap-2">
            <Link to="/demo-padel" className="hidden sm:inline-flex btn !py-2 !text-base bg-white/15 text-white hover:bg-white/25 backdrop-blur">Ver demo</Link>
            <Link to="/login" className="btn !py-2 !text-base bg-white text-cancha-800">Ingresar</Link>
          </div>
        </nav>

        {/* 1. Hero */}
        <div ref={panel(0)} className={`${base} top-[16%] md:top-[22%]`}>
          <div className="max-w-6xl mx-auto">
            <p className="flex items-center gap-2 font-display font-bold uppercase tracking-wider text-pelota-400"><Pelota className="w-5 h-5" /> Pádel · Fútbol 5 · Tenis</p>
            <h1 className="mt-3 text-6xl md:text-8xl italic leading-[.85] drop-shadow-lg">Chau cuaderno.<br /><span className="text-pelota-400">Hola cancha llena.</span></h1>
            <p className="mt-6 text-lg text-white/85 max-w-md">Los jugadores ven qué turnos hay libres y reservan desde el celular pagando la seña con Mercado Pago. Se terminaron los que reservan y no vienen.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#planes" className="btn-pelota">Quiero mi club online</a>
              <Link to="/demo-padel" className="btn border-2 border-white/40 text-white hover:bg-white/10 backdrop-blur">Probar como jugador</Link>
            </div>
          </div>
        </div>

        {/* 2. Reserva desde el celu */}
        <div ref={panel(1)} className={`${base} bottom-[10%] md:bottom-auto md:top-[30%]`} style={{ opacity: 0 }}>
          <div className="max-w-6xl mx-auto flex md:justify-end">
            <div className="max-w-sm rounded-3xl bg-cancha-950/60 md:bg-transparent p-5 md:p-0 backdrop-blur md:backdrop-blur-none">
              <p className="etiqueta text-pelota-400">01 · Reservas 24/7</p>
              <h2 className="mt-2 text-5xl md:text-6xl italic leading-[.9]">Reservan desde el celu.</h2>
              <p className="mt-4 text-white/85">Grilla clara de turnos libres por cancha, con el precio de cada horario. Vos mirás cómo se llena.</p>
            </div>
          </div>
        </div>

        {/* 3. Seña con Mercado Pago */}
        <div ref={panel(2)} className={`${base} bottom-[10%] md:bottom-auto md:top-[26%]`} style={{ opacity: 0 }}>
          <div className="max-w-6xl mx-auto">
            <div className="max-w-sm rounded-3xl bg-cancha-950/60 md:bg-transparent p-5 md:p-0 backdrop-blur md:backdrop-blur-none">
              <p className="etiqueta text-pelota-400">02 · Seña online</p>
              <h2 className="mt-2 text-5xl md:text-6xl italic leading-[.9]">La seña cae en tu Mercado Pago.</h2>
              <p className="mt-4 text-white/85">La plata va directo a tu cuenta. Si no paga en 15 minutos, el turno se libera solo.</p>
            </div>
          </div>
        </div>

        {/* 4. Funciones */}
        <div ref={panel(3)} className={`${base} top-[14%] bottom-[8%] flex flex-col items-center text-center`} style={{ opacity: 0 }}>
          <p className="etiqueta text-pelota-400">03 · Todo tu club</p>
          <h2 className="mt-2 text-5xl md:text-7xl italic leading-[.9] drop-shadow-lg">Un solo lugar para todo.</h2>
          <ul className="sr-only">{funciones.map(f => <li key={f.titulo}>{f.titulo}: {f.desc}</li>)}</ul>
          <a href="#planes" className="btn-pelota mt-auto inline-flex">Ver planes</a>
        </div>

        <div ref={pista} className="pointer-events-none absolute bottom-6 inset-x-0 flex flex-col items-center text-white/70 text-sm font-semibold">
          Deslizá <ChevronDown className="animate-bounce" />
        </div>
      </div>
    </section>
  );
}
