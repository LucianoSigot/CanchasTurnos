import { useEffect, useState } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { CalendarPlus, MessageCircle, XCircle, CheckCircle2, Hourglass, MapPin } from 'lucide-react';
import { get, post } from '../api';
import { $, DEPORTE, fechaLarga, Cargando, Pelota, CanchaMini } from '../ui';

const ESTADOS = {
  confirmada: ['¡Turno confirmado!', 'bg-cesped-500', CheckCircle2],
  jugada: ['Turno jugado', 'bg-cancha-600', CheckCircle2],
  pendiente_pago: ['Falta pagar la seña', 'bg-amber-500', Hourglass],
  cancelada: ['Reserva cancelada', 'bg-red-500', XCircle],
  ausente: ['No se presentó', 'bg-red-500', XCircle],
};

export default function Reserva() {
  const { token } = useParams();
  const [qs, setQs] = useSearchParams();
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    const pid = qs.get('payment_id');
    const p = pid && /^\d+$/.test(pid) ? post(`/reserva/${token}/verificar`, { payment_id: pid }) : get(`/reserva/${token}`);
    p.then(d => { setR(d); if (pid) setQs({}, { replace: true }) }).catch(e => setError(e.message));
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const cancelar = async () => { try { setR(await post(`/reserva/${token}/cancelar`)); setConfirmar(false) } catch (e) { setError(e.message); setConfirmar(false); get(`/reserva/${token}`).then(setR).catch(() => {}) } };

  if (error && !r) return <div className="min-h-screen grid place-items-center p-6 text-center"><div><h1 className="text-4xl text-cancha-800">Reserva no encontrada</h1><p className="text-cancha-500">{error}</p></div></div>;
  if (!r) return <Cargando />;
  const [titulo, color, Icono] = ESTADOS[r.estado] || ESTADOS.confirmada;
  const fin = (() => { const [hh, mm] = r.hora.split(':').map(Number); const t = hh * 60 + mm + r.duracion; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}${String(t % 60).padStart(2, '0')}00` })();
  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${DEPORTE[r.deporte]} · ${r.cancha}`)}&dates=${r.fecha.replaceAll('-', '')}T${r.hora.replace(':', '')}00/${r.fecha.replaceAll('-', '')}T${fin}&ctz=America/Argentina/Buenos_Aires&location=${encodeURIComponent(`${r.complejo}${r.direccion ? ', ' + r.direccion : ''}`)}`;
  const saldo = Math.max(r.precio - r.cobrado, 0);
  const activa = ['confirmada', 'pendiente_pago'].includes(r.estado);

  return (
    <div className="min-h-screen fondo-cancha px-4 py-8 flex items-start sm:items-center justify-center">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-4"><span className="flex items-center gap-2 font-display text-xl font-bold uppercase text-white"><Pelota className={`w-6 h-6 ${r.estado === 'confirmada' ? 'pelota-rebote' : ''}`} /> {r.complejo}</span></div>
        <article className={`rounded-3xl bg-white overflow-hidden shadow-2xl ${r.estado === 'confirmada' ? 'ticket-imprime' : 'aparecer'}`} data-testid="ticket">
          <div className={`${color} text-white px-6 py-4 flex items-center gap-3`}>
            <Icono size={28} /><h1 className="text-3xl leading-none" data-testid="estado">{titulo}</h1>
          </div>
          <div className="p-6">
            <div className="flex items-center gap-4">
              <CanchaMini className="w-20 shrink-0" />
              <div>
                <p className="etiqueta">{DEPORTE[r.deporte]} · {r.cancha}</p>
                <p className="font-display text-5xl font-extrabold text-cancha-800 leading-none">{r.hora}</p>
                <p className="text-cancha-600">{fechaLarga(r.fecha)} · {r.duracion}'</p>
              </div>
            </div>
            {/* corte de ticket */}
            <div className="relative my-5 border-t-2 border-dashed border-cancha-100"><span className="absolute -left-9 -top-3 h-6 w-6 rounded-full fondo-cancha" /><span className="absolute -right-9 -top-3 h-6 w-6 rounded-full fondo-cancha" /></div>
            <dl className="space-y-1 text-cancha-700">
              <div className="flex justify-between"><dt>A nombre de</dt><dd className="font-semibold">{r.nombre}</dd></div>
              {r.extras.map((e, i) => <div key={i} className="flex justify-between"><dt>{e.cantidad} × {e.descripcion}</dt><dd>{$(e.cantidad * e.precio_unit)}</dd></div>)}
              <div className="flex justify-between"><dt>Total</dt><dd className="font-semibold">{$(r.precio)}</dd></div>
              {r.cobrado > 0 && <div className="flex justify-between text-cesped-600"><dt>Seña pagada</dt><dd className="font-semibold" data-testid="pagado">{$(r.cobrado)}</dd></div>}
              {activa && <div className="flex justify-between text-lg border-t border-cancha-50 pt-2"><dt className="font-semibold">A pagar en el club</dt><dd className="font-display text-2xl font-extrabold" data-testid="saldo">{$(saldo)}</dd></div>}
            </dl>
            {r.estado === 'pendiente_pago' && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Si no completaste el pago, el turno se libera solo a los 15 minutos. Podés volver a reservarlo.</p>}
            {r.sena_devuelta ? <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="devolucion">Te devolvimos la seña de <b>{$(r.sena)}</b> por Mercado Pago. Puede tardar unos días en verse en tu tarjeta o cuenta.</p>
              : r.nota && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{r.nota}{r.cobrado > 0 ? '. El club te va a contactar por la devolución de la seña.' : ''}</p>}
            {r.direccion && <p className="mt-4 flex items-center gap-1 text-sm text-cancha-500"><MapPin size={14} /> {r.direccion}</p>}
            {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-red-700 text-sm font-semibold">{error}</p>}
            <div className="mt-5 grid gap-2">
              {r.estado === 'confirmada' && <a href={gcal} target="_blank" rel="noopener noreferrer" className="btn-pelota"><CalendarPlus size={20} /> Agendar</a>}
              {r.whatsapp && <a href={`https://wa.me/${r.whatsapp}?text=${encodeURIComponent(`Hola! Tengo un turno el ${fechaLarga(r.fecha)} a las ${r.hora} (${r.cancha}).`)}`} target="_blank" rel="noopener noreferrer" className="btn-borde"><MessageCircle size={20} /> Escribir al club</a>}
              {activa && !r.cancelable && <div className="rounded-xl bg-amber-50 p-3 text-center text-sm text-amber-800" data-testid="no-cancelable">Faltan menos de {r.cancelacion_horas} hs para el turno: ya no se puede cancelar online. <b>Escribile al club</b> si no podés ir.</div>}
              {r.cancelable && !confirmar && <button onClick={() => setConfirmar(true)} className="text-sm text-red-600 font-semibold py-2">Cancelar reserva</button>}
              {confirmar && <div className="rounded-xl border-2 border-red-200 p-3 text-center">
                <p className="text-sm mb-2">¿Seguro? El turno se libera para otros jugadores.{r.cobrado > 0 ? ' Te devolvemos la seña por Mercado Pago.' : ''}</p>
                <div className="grid grid-cols-2 gap-2"><button onClick={() => setConfirmar(false)} className="btn-borde !py-2 !text-base">Volver</button><button onClick={cancelar} className="btn !py-2 !text-base bg-red-500 text-white">Sí, cancelar</button></div>
              </div>}
              {!activa && <Link to={`/${r.slug}`} className="btn-azul">Reservar otro turno</Link>}
            </div>
            {r.cancelable && <p className="mt-3 text-center text-xs text-cancha-400">Cancelación online hasta {r.cancelacion_horas} hs antes</p>}
          </div>
        </article>
        <p className="mt-4 text-center text-sm text-white/70">Guardá este link: es tu comprobante.</p>
      </div>
    </div>
  );
}
