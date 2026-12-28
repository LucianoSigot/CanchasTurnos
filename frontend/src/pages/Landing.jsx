import { useState } from 'react';
import { useRevelar, sinMovimiento } from '../anim';
import Experiencia, { hayWebGL } from '../landing3d/Experiencia';
import { esArgentina, lineaDolares } from '../pais';
import { Link } from 'react-router-dom';
import { CalendarCheck, Wallet, Repeat, BarChart3, CupSoda, Smartphone, Check, X } from 'lucide-react';
import { Logo, Pelota, CanchaMini } from '../ui';

const PLANES = [
  { id: 'basico', titulo: 'Básico', precio: 30000, usd: 25, canchas: 'Hasta 2 canchas', f: ['Reservas online 24/7', 'Seña con Mercado Pago', 'Turnos fijos semanales', 'Precios por horario'] },
  { id: 'club', titulo: 'Club', precio: 45000, usd: 39, canchas: 'Hasta 5 canchas', destacado: true, f: ['Todo lo del Básico', 'Venta de bebidas y alquiler de paletas', 'Caja por cancha', 'Soporte por WhatsApp'] },
  { id: 'grande', titulo: 'Complejo', precio: 65000, usd: 55, canchas: 'Canchas ilimitadas', f: ['Todo lo del Club', 'Pádel, fútbol 5 y tenis', 'Reportes mensuales', 'Soporte prioritario'] },
];

const FUNCIONES = [
  { I: Smartphone, emoji: '📱', titulo: 'Reserva desde el celu', desc: 'Grilla clara de turnos libres por cancha, con el precio de cada horario.' },
  { I: Wallet, emoji: '💳', titulo: 'Seña con Mercado Pago', desc: 'La plata va directo a tu cuenta. Si no paga en 15 minutos, el turno se libera.' },
  { I: CalendarCheck, emoji: '🕗', titulo: 'Precios por horario', desc: 'Más caro de noche y los findes. Tarifas por cancha si querés.' },
  { I: Repeat, emoji: '🔁', titulo: 'Turnos fijos', desc: 'El grupo de los martes queda agendado solo, semana a semana.' },
  { I: CupSoda, emoji: '🥤', titulo: 'Bebidas y paletas', desc: 'Vendé agua, Gatorade o alquilá paletas y se suma a la cuenta del turno.' },
  { I: BarChart3, emoji: '📊', titulo: 'Caja por cancha', desc: 'Sabés cuánto facturó cada cancha y cuánto vendiste de extras.' },
];

// Experiencia 3D solo si hay WebGL y el usuario no pidió reducir movimiento; si no, la landing clásica.
const usar3D = () => typeof window !== 'undefined' && !sinMovimiento() && hayWebGL();

// Links de suscripción de Mercado Pago por plan (frontend/.env). Si un plan no tiene link, el botón va a WhatsApp.
const LINKS_MP = { basico: import.meta.env.VITE_MP_LINK_BASICO || '', club: import.meta.env.VITE_MP_LINK_CLUB || '', grande: import.meta.env.VITE_MP_LINK_GRANDE || '' };

export default function Landing() {
  const [plan, setPlan] = useState(null);
  const [con3D] = useState(usar3D);
  useRevelar();
  const [moneda, setMoneda] = useState(esArgentina() ? 'ARS' : 'USD');
  const precio = (pl) => moneda === 'ARS' ? `$${pl.precio.toLocaleString('es-AR')}` : `US$ ${pl.usd}`;
  const [lead, setLead] = useState({ nombre: '', club: '' });
  const [pagando, setPagando] = useState(false); // ya abrió Mercado Pago: falta que avise por WhatsApp
  const cerrar = () => { setPlan(null); setPagando(false) };
  // link de suscripción de Mercado Pago del plan (solo pesos; en dólares se coordina por WhatsApp)
  const linkMP = plan && moneda === 'ARS' ? LINKS_MP[plan.id] : '';
  const enviar = (e) => {
    e.preventDefault();
    if (linkMP && !pagando) { window.open(linkMP, '_blank', 'noopener'); setPagando(true); return }
    const msg = pagando ? `Hola! Soy ${lead.nombre} del club *${lead.club}*. Me suscribí a CanchasPro, plan *${plan.titulo}* (${precio(plan)}/mes) por Mercado Pago. ¿Me activan la cuenta?`
      : `Hola! Soy ${lead.nombre} del club *${lead.club}*. Me interesa CanchasPro, plan *${plan.titulo}* (${precio(plan)}/mes).${moneda === 'USD' ? lineaDolares() : ''}`;
    window.open(`https://wa.me/${import.meta.env.VITE_SOPORTE_WA || ''}?text=${encodeURIComponent(msg)}`, '_blank');
    cerrar();
  };
  return (
    <div className="min-h-screen">
      {con3D ? <Experiencia funciones={FUNCIONES} /> : (<>
      <header className="fondo-cancha text-white">
        <nav className="max-w-6xl mx-auto flex items-center justify-between px-4 py-4">
          <Logo claro />
          <div className="flex items-center gap-2">
            <Link to="/demo-padel" className="hidden sm:inline-flex btn !py-2 !text-base bg-white/15 text-white hover:bg-white/25">Ver demo</Link>
            <Link to="/login" className="btn !py-2 !text-base bg-white text-cancha-800">Ingresar</Link>
          </div>
        </nav>
        <div className="max-w-6xl mx-auto px-4 pt-10 pb-20 grid md:grid-cols-2 gap-10 items-center">
          <div>
            <p className="flex items-center gap-2 font-display font-bold uppercase tracking-wider text-pelota-400"><Pelota className="w-5 h-5" /> Pádel · Fútbol 5 · Tenis</p>
            <h1 className="mt-3 text-6xl md:text-8xl italic leading-[.85]">Chau cuaderno.<br /><span className="text-pelota-400">Hola cancha llena.</span></h1>
            <p className="mt-6 text-lg text-white/85 max-w-md">Los jugadores ven qué turnos hay libres y reservan desde el celular pagando la seña con Mercado Pago. Se terminaron los que reservan y no vienen.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#planes" className="btn-pelota">Quiero mi club online</a>
              <Link to="/demo-padel" className="btn border-2 border-white/40 text-white hover:bg-white/10">Probar como jugador</Link>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-md">
            <CanchaMini className="w-full drop-shadow-2xl rotate-[-4deg]" />
            <div className="absolute -bottom-6 -right-2 rounded-2xl bg-white p-4 text-cancha-900 shadow-xl rotate-[3deg]">
              <p className="etiqueta">Cancha 2 · Hoy</p>
              <p className="font-display text-4xl font-extrabold leading-none">20:00</p>
              <p className="text-sm text-cesped-600 font-semibold">✓ Seña pagada</p>
            </div>
            <Pelota className="absolute -top-4 left-6 w-12 h-12 animate-bounce" />
          </div>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-4 py-16 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {FUNCIONES.map(({ I, titulo: t, desc: d }, i) => (
          <div key={t} className="revelar tarjeta p-6" style={{ transitionDelay: `${(i % 3) * 90}ms` }}>
            <div className="h-11 w-11 rounded-xl bg-pelota-400 grid place-items-center mb-4"><I className="text-cancha-900" /></div>
            <h3 className="text-2xl text-cancha-800">{t}</h3>
            <p className="text-cancha-600 mt-1">{d}</p>
          </div>
        ))}
      </section>

      </>)}

      <section id="planes" className="bg-cancha-900 text-white py-16 px-4">
        <h2 className="text-center text-5xl md:text-6xl italic">Planes</h2>
        <p className="text-center text-white/70 mt-2">14 días gratis · sin comisión por reserva</p>
        <div className="mt-5 flex justify-center gap-2 text-sm font-bold" role="group" aria-label="Moneda">{['ARS', 'USD'].map(m => <button key={m} type="button" aria-pressed={moneda === m} onClick={() => setMoneda(m)} className={`rounded-full px-4 py-1.5 ${moneda === m ? 'bg-pelota-400 text-cancha-900' : 'border border-white/30 text-white/80'}`}>{m === 'ARS' ? '🇦🇷 Pesos' : '🌎 Dólares'}</button>)}</div>
        <div className="max-w-5xl mx-auto mt-10 grid md:grid-cols-3 gap-5">
          {PLANES.map(p => (
            <div key={p.id} data-plan={p.id} className={`revelar rounded-3xl p-7 flex flex-col ${p.destacado ? 'bg-pelota-400 text-cancha-950 md:-translate-y-3' : 'bg-cancha-800'}`}>
              <h3 className="text-3xl">{p.titulo}</h3>
              <p className={`font-semibold ${p.destacado ? 'text-cancha-800' : 'text-pelota-400'}`}>{p.canchas}</p>
              <p className="my-5 font-display text-5xl font-extrabold">{precio(p)}<span className="text-lg font-semibold opacity-70">/mes</span></p>
              <ul className="space-y-2 flex-1">{p.f.map(x => <li key={x} className="flex gap-2"><Check size={18} className="shrink-0 mt-0.5" />{x}</li>)}</ul>
              <button onClick={() => setPlan(p)} className={`mt-6 ${p.destacado ? 'btn bg-cancha-900 text-pelota-400' : 'btn-pelota'}`}>Elegir {p.titulo}</button>
            </div>
          ))}
        </div>
      </section>
      <footer className="py-8 text-center text-sm text-cancha-500">CanchasPro · <Link to="/demo-padel">Demo pádel</Link> · <Link to="/demo-futbol">Demo fútbol 5</Link> · <Link to="/terminos">Términos</Link> · <Link to="/privacidad">Privacidad</Link></footer>

      {plan && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-cancha-950/70 p-4" role="dialog" aria-label="Contacto" onClick={cerrar}>
          <form onSubmit={enviar} onClick={e => e.stopPropagation()} className="w-full max-w-sm rounded-3xl bg-white p-6">
            <div className="flex justify-between"><h2 className="text-3xl text-cancha-800">Plan {plan.titulo}</h2><button type="button" aria-label="Cerrar" onClick={cerrar}><X /></button></div>
            <p className="text-cancha-500 mb-4">{pagando ? 'Se abrió Mercado Pago en otra pestaña. Cuando termines de suscribirte, avisanos por WhatsApp y activamos tu club.'
              : linkMP ? `Te suscribís con Mercado Pago (${precio(plan)}/mes, se debita solo cada mes) y activamos tu club.`
              : moneda === 'USD' ? 'Te escribimos por WhatsApp para coordinar el pago en dólares por transferencia.' : 'Te escribimos por WhatsApp para dar de alta tu club.'}</p>
            <input required className="input mb-3" placeholder="Tu nombre" value={lead.nombre} onChange={e => setLead({ ...lead, nombre: e.target.value })} />
            <input required className="input" placeholder="Nombre del club" value={lead.club} onChange={e => setLead({ ...lead, club: e.target.value })} />
            <button className="btn-pelota w-full mt-4">{pagando ? 'Ya pagué: avisar por WhatsApp' : linkMP ? 'Suscribirme con Mercado Pago' : 'Contactar por WhatsApp'}</button>
            {pagando && <a href={linkMP} target="_blank" rel="noopener noreferrer" className="mt-3 block text-center text-sm text-cancha-600 underline">Volver a abrir Mercado Pago</a>}
            <p className="mt-3 text-center text-xs text-cancha-500">Al continuar aceptás los <a href="/terminos" target="_blank" rel="noopener" className="underline">Términos</a> y la <a href="/privacidad" target="_blank" rel="noopener" className="underline">Política de privacidad</a>.</p>
          </form>
        </div>
      )}
    </div>
  );
}
