import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { MapPin, MessageCircle, X, Minus, Plus, Clock, Umbrella, ShieldCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { get, post } from '../api';
import { $, DEPORTE, sumarDias, fechaLarga, CanchaMini, Cargando, Pelota } from '../ui';

const chipDia = (f, hoy) => {
  if (f === hoy) return ['Hoy', ''];
  if (f === sumarDias(hoy, 1)) return ['Mañana', ''];
  const d = new Date(f + 'T12:00:00');
  return [d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', ''), d.getDate()];
};

export default function Complejo() {
  const { slug } = useParams();
  const nav = useNavigate();
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const [fecha, setFecha] = useState(null);
  const [deporte, setDeporte] = useState('todos');
  const [grilla, setGrilla] = useState(null);
  const [sel, setSel] = useState(null); // { cancha, turno }
  // carrusel de fechas: flechas, arrastrar con el mouse y rueda; el tap/clic no selecciona si en realidad fue un arrastre
  const tiraRef = useRef(null), arrastre = useRef(null), movio = useRef(false);
  const mover = (px) => tiraRef.current?.scrollBy({ left: px, behavior: 'smooth' });
  const inicioArrastre = (e) => { if (e.pointerType !== 'mouse') return; arrastre.current = { x: e.clientX, left: tiraRef.current.scrollLeft }; movio.current = false };
  const arrastrando = (e) => { const a = arrastre.current; if (!a) return; const dx = e.clientX - a.x; if (Math.abs(dx) > 4) movio.current = true; tiraRef.current.scrollLeft = a.left - dx };
  const finArrastre = () => { arrastre.current = null };
  const elegirFecha = (f) => { if (!movio.current) setFecha(f) };

  useEffect(() => {
    get(`/complejo/${slug}`).then(d => { setC(d); setFecha(d.hoy); document.title = `${d.nombre} · Reservá tu cancha` }).catch(e => setError(e.message));
  }, [slug]);
  useEffect(() => {
    if (!fecha) return;
    setGrilla(null);
    get(`/complejo/${slug}/disponibilidad?fecha=${fecha}`).then(d => setGrilla(d.canchas)).catch(e => setError(e.message));
  }, [slug, fecha]);
  const recargar = () => get(`/complejo/${slug}/disponibilidad?fecha=${fecha}`).then(d => setGrilla(d.canchas));

  if (error && !c) return <div className="min-h-screen fondo-cancha grid place-items-center p-6 text-center text-white"><div><Pelota className="w-12 h-12 mx-auto mb-4" /><h1 className="text-4xl">Club no encontrado</h1><p className="opacity-80 mt-2">Revisá el link que te pasaron.</p></div></div>;
  if (!c) return <Cargando />;
  const dias = Array.from({ length: c.dias + 1 }, (_, i) => sumarDias(c.hoy, i));
  const deportes = [...new Set(c.canchas.map(k => k.deporte))];
  const visibles = (grilla || []).filter(k => deporte === 'todos' || k.deporte === deporte);

  return (
    <div className="min-h-screen pb-16">
      <header className="fondo-cancha text-white">
        <div className="max-w-3xl mx-auto px-4 pt-6 pb-10">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-display font-bold uppercase tracking-wider text-pelota-400"><Pelota className="w-5 h-5" /> Reservá online</span>
            {c.whatsapp && <a href={`https://wa.me/${c.whatsapp}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold backdrop-blur hover:bg-white/25"><MessageCircle size={16} /> WhatsApp</a>}
          </div>
          <h1 className="mt-6 text-5xl md:text-7xl italic leading-[.9] drop-shadow">{c.nombre}</h1>
          {c.direccion && <p className="mt-3 flex items-center gap-1 text-white/85"><MapPin size={16} /> {c.direccion}</p>}
          <p className="mt-1 flex items-center gap-1 text-white/85"><Clock size={16} /> Turnos de {c.duracion} minutos{c.pago_online ? ` · seña del ${c.sena_pct}% con Mercado Pago` : ''}</p>
        </div>
      </header>

      <div className="sticky top-0 z-20 bg-cancha-50/95 backdrop-blur border-b border-cancha-100">
        <div className="max-w-3xl mx-auto px-4 py-3">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Días anteriores" onClick={() => mover(-180)} className="shrink-0 h-9 w-9 rounded-full bg-white border border-cancha-100 grid place-items-center text-cancha-700 hover:bg-cancha-50"><ChevronLeft size={18} /></button>
            <div ref={tiraRef} className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 [scrollbar-width:none] select-none cursor-grab active:cursor-grabbing" role="tablist" aria-label="Día"
              onPointerDown={inicioArrastre} onPointerMove={arrastrando} onPointerUp={finArrastre} onPointerLeave={finArrastre} onPointerCancel={finArrastre}>
              {dias.map(f => { const [a, b] = chipDia(f, c.hoy); return (
                <button key={f} role="tab" aria-selected={fecha === f} data-fecha={f} onClick={() => elegirFecha(f)} draggable={false}
                  className={`shrink-0 min-w-[64px] rounded-xl px-3 py-2 text-center font-display uppercase leading-tight transition ${fecha === f ? 'bg-cancha-700 text-pelota-400 shadow' : 'bg-white text-cancha-700 border border-cancha-100'}`}>
                  <div className="text-sm font-bold">{a}</div>{b !== '' && <div className="text-xl font-extrabold">{b}</div>}
                </button>
              ) })}
            </div>
            <button type="button" aria-label="Días siguientes" onClick={() => mover(180)} className="shrink-0 h-9 w-9 rounded-full bg-white border border-cancha-100 grid place-items-center text-cancha-700 hover:bg-cancha-50"><ChevronRight size={18} /></button>
          </div>
          {deportes.length > 1 && (
            <div className="mt-2 flex gap-2">
              {['todos', ...deportes].map(d => <button key={d} onClick={() => setDeporte(d)} className={`rounded-full px-3 py-1 text-sm font-semibold ${deporte === d ? 'bg-cesped-500 text-white' : 'bg-white text-cancha-700 border border-cancha-100'}`}>{d === 'todos' ? 'Todos' : DEPORTE[d]}</button>)}
            </div>
          )}
        </div>
      </div>

      <main className="max-w-3xl mx-auto px-4 mt-5 space-y-4">
        {!grilla ? <Cargando texto="Buscando turnos" /> : visibles.map(k => {
          const futuros = k.turnos.filter(t => !t.pasado);
          const libres = futuros.filter(t => t.libre).length;
          return (
            <section key={k.id} className="tarjeta p-4" aria-label={k.nombre}>
              <div className="flex items-center gap-3 mb-3">
                <CanchaMini className="w-16 shrink-0" techada={k.techada} />
                <div className="min-w-0">
                  <h2 className="text-2xl leading-none text-cancha-800">{k.nombre}</h2>
                  <p className="text-sm text-cancha-500 flex items-center gap-1">{DEPORTE[k.deporte]}{k.techada ? <><span>·</span><Umbrella size={13} /> techada</> : ''} · {libres ? `${libres} libre${libres > 1 ? 's' : ''}` : 'completa'}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {!futuros.length && <p className="col-span-full text-sm text-cancha-400">Ya no quedan turnos hoy. Mirá mañana.</p>}
                {futuros.map(t => t.libre ? (
                  <button key={t.hora} data-turno={`${k.id}-${t.hora}`} onClick={() => setSel({ cancha: k, turno: t })}
                    className="rounded-xl border-2 border-pelota-500 bg-pelota-400/20 px-2 py-2 text-center hover:bg-pelota-400 transition">
                    <div className="font-display text-xl font-extrabold text-cancha-900">{t.hora}</div>
                    <div className="text-xs font-semibold text-cancha-700">{$(t.precio)}</div>
                  </button>
                ) : (
                  <div key={t.hora} className="rounded-xl bg-cancha-100/60 px-2 py-2 text-center text-cancha-300" aria-label={`${t.hora} ocupado`}>
                    <div className="font-display text-xl font-bold line-through">{t.hora}</div><div className="text-xs">ocupado</div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {grilla && !visibles.length && <p className="text-center text-cancha-500 py-10">No hay canchas para este día.</p>}
        <p className="text-center text-xs text-cancha-400 pt-6">Reservas con <Link to="/" className="font-semibold">CanchasPro</Link> · <Link to="/login">Acceso del club</Link> · <Link to="/terminos">Términos</Link> · <Link to="/privacidad">Privacidad</Link></p>
      </main>

      {sel && <ModalReserva c={c} slug={slug} fecha={fecha} sel={sel} cerrar={() => setSel(null)} alOcupado={() => { setSel(null); recargar() }} nav={nav} />}
    </div>
  );
}

function ModalReserva({ c, slug, fecha, sel, cerrar, alOcupado, nav }) {
  const [f, setF] = useState({ nombre: '', telefono: '' });
  const [extras, setExtras] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const totalExtras = c.extras.reduce((a, e) => a + (extras[e.id] || 0) * e.precio, 0);
  const total = sel.turno.precio + totalExtras;
  const sena = c.pago_online ? Math.round((total * c.sena_pct) / 100 / 100) * 100 : 0;
  const cambiar = (eid, d) => setExtras(x => ({ ...x, [eid]: Math.max(0, Math.min(8, (x[eid] || 0) + d)) }));

  const reservar = async (e) => {
    e.preventDefault(); setEnviando(true); setError('');
    try {
      const r = await post(`/complejo/${slug}/reservar`, { cancha_id: sel.cancha.id, fecha, hora: sel.turno.hora, ...f,
        extras: Object.entries(extras).filter(([, n]) => n > 0).map(([producto_id, cantidad]) => ({ producto_id: Number(producto_id), cantidad })) });
      if (r.pago_url) window.location.href = r.pago_url; else nav(`/reserva/${r.token}`);
    } catch (err) {
      if (err.status === 409) { alert(err.message); return alOcupado() }
      setError(err.message); setEnviando(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-cancha-950/60 backdrop-blur-sm" role="dialog" aria-label="Reservar turno" onClick={cerrar}>
      <form onSubmit={reservar} onClick={e => e.stopPropagation()} className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white p-5 hoja-sube">
        <div className="flex items-start justify-between">
          <div>
            <p className="etiqueta">{sel.cancha.nombre}</p>
            <h2 className="text-4xl text-cancha-800 leading-none">{sel.turno.hora} <span className="text-xl text-cancha-500">· {c.duracion}'</span></h2>
            <p className="text-cancha-600">{fechaLarga(fecha)}</p>
          </div>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-full p-2 hover:bg-cancha-50"><X /></button>
        </div>
        <div className="mt-4 space-y-3">
          <input required className="input" placeholder="Tu nombre y apellido" aria-label="Nombre" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} />
          <input required className="input" placeholder="Tu WhatsApp (ej: 2657123456)" aria-label="WhatsApp" inputMode="tel" value={f.telefono} onChange={e => setF({ ...f, telefono: e.target.value })} />
        </div>
        {c.extras.length > 0 && (
          <div className="mt-4">
            <p className="etiqueta mb-2">¿Necesitás algo?</p>
            {c.extras.map(e => (
              <div key={e.id} className="flex items-center justify-between py-2 border-b border-cancha-50">
                <div><div className="font-semibold">{e.nombre}</div><div className="text-sm text-cancha-500">{$(e.precio)} c/u</div></div>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label={`Quitar ${e.nombre}`} onClick={() => cambiar(e.id, -1)} className="h-9 w-9 rounded-full border-2 border-cancha-100 grid place-items-center"><Minus size={16} /></button>
                  <span className="w-5 text-center font-display text-xl font-bold" data-testid={`extra-${e.nombre}`}>{extras[e.id] || 0}</span>
                  <button type="button" aria-label={`Agregar ${e.nombre}`} onClick={() => cambiar(e.id, 1)} className="h-9 w-9 rounded-full bg-cancha-600 text-white grid place-items-center"><Plus size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 rounded-2xl bg-cancha-50 p-4">
          <div className="flex justify-between"><span>Cancha</span><b>{$(sel.turno.precio)}</b></div>
          {totalExtras > 0 && <div className="flex justify-between"><span>Extras</span><b>{$(totalExtras)}</b></div>}
          <div className="flex justify-between text-lg border-t border-cancha-100 mt-2 pt-2"><span className="font-semibold">Total</span><b data-testid="total">{$(total)}</b></div>
          {sena > 0 && <div className="flex justify-between text-cesped-600"><span className="font-semibold">Seña ahora ({c.sena_pct}%)</span><b data-testid="sena">{$(sena)}</b></div>}
          {sena > 0 && <p className="text-xs text-cancha-500 mt-1">El resto lo pagás en el club. Tenés 15 minutos para pagar la seña o el turno se libera.</p>}
        </div>
        {error && <p className="mt-3 text-red-600 font-semibold">{error}</p>}
        <button disabled={enviando} className="btn-pelota w-full mt-4">{enviando ? 'Reservando…' : sena ? `Pagar seña ${$(sena)}` : 'Confirmar reserva'}</button>
        <p className="mt-3 flex items-center justify-center gap-1 text-xs text-cancha-400"><ShieldCheck size={14} /> {sena ? 'Pago seguro con Mercado Pago' : 'Te guardamos el turno al instante'}</p>
        <p className="mt-2 text-center text-[11px] text-cancha-400">Al reservar aceptás los <a href="/terminos" target="_blank" rel="noopener" className="underline">Términos</a> y la <a href="/privacidad" target="_blank" rel="noopener" className="underline">Política de privacidad</a>.</p>
      </form>
    </div>
  );
}
