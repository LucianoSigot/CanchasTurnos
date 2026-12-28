import { useEffect, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Plus, Repeat, Globe, Store, X, MessageCircle, AlertTriangle, XCircle } from 'lucide-react';
import { get, post, patch, del } from '../api';
import { $, fechaLarga, sumarDias, hoyAR, Cargando, DEPORTE } from '../ui';

const COLOR = {
  confirmada: 'bg-cancha-600 text-white', pendiente_pago: 'bg-amber-400 text-amber-950', jugada: 'bg-cesped-500 text-white', ausente: 'bg-red-500 text-white',
};
const ESTADO = { confirmada: 'Confirmada', pendiente_pago: 'Esperando seña', jugada: 'Jugada', ausente: 'Ausente' };
const ORIGEN = { online: [Globe, 'Online'], mostrador: [Store, 'Mostrador'], fijo: [Repeat, 'Fijo'] };

// lo que falta cobrar de una reserva: saldo del turno + extras agregados después (se ve igual en la celda y en el detalle)
const extrasPendientes = (r) => r.extras.filter(e => !e.incluido && !e.pagado).reduce((a, e) => a + e.cantidad * e.precio_unit, 0);
const aCobrarDe = (r) => Math.max(r.precio - r.cobrado, 0) + extrasPendientes(r);

const QUIEN_CANCELO = { jugador: 'canceló el jugador', club: 'canceló el club', pago_tarde: 'pagó tarde, turno ya ocupado', otro: 'cancelada' };
const SENA_CANCELADA = { devuelta_mp: ['Seña devuelta por Mercado Pago', 'bg-emerald-100 text-emerald-800'], devuelta_mano: ['Seña devuelta a mano', 'bg-emerald-100 text-emerald-800'],
  falta_devolver: ['FALTA DEVOLVER la seña', 'bg-amber-200 text-amber-900'], sin_sena: ['Sin seña pagada', 'bg-cancha-50 text-cancha-600'] };

export default function Grilla({ toast }) {
  const [fecha, setFecha] = useState(hoyAR());
  const [g, setG] = useState(null);
  const [productos, setProductos] = useState([]);
  const [abierta, setAbierta] = useState(null);   // reserva
  const [nueva, setNueva] = useState(null);       // { cancha, hora }
  const cargar = useCallback(() => get(`/admin/grilla?fecha=${fecha}`).then(setG).catch(e => toast(e.message, true)), [fecha, toast]);
  useEffect(() => { setG(null); cargar() }, [cargar]);
  useEffect(() => { get('/admin/config').then(d => setProductos(d.productos)).catch(() => {}) }, []);
  useEffect(() => { if (abierta && g) setAbierta(g.reservas.find(r => r.id === abierta.id) || null) }, [g]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!g) return <Cargando />;
  const horas = g.canchas[0]?.turnos.map(t => t.hora) || [];
  const reservaEn = (cid, hora) => g.reservas.find(r => r.cancha_id === cid && r.hora_txt === hora);
  const ocupacion = g.canchas.length && horas.length ? Math.round(g.reservas.length / (g.canchas.length * horas.length) * 100) : 0;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <p className="etiqueta">Grilla del día · {ocupacion}% ocupada</p>
          <h1 className="text-4xl md:text-5xl text-cancha-800 leading-none">{fechaLarga(fecha)}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button aria-label="Día anterior" onClick={() => setFecha(sumarDias(fecha, -1))} className="btn-borde !px-3"><ChevronLeft /></button>
          <button onClick={() => setFecha(hoyAR())} className="btn-borde">Hoy</button>
          <button aria-label="Día siguiente" onClick={() => setFecha(sumarDias(fecha, 1))} className="btn-borde !px-3"><ChevronRight /></button>
          <input type="date" aria-label="Elegir fecha" value={fecha} onChange={e => e.target.value && setFecha(e.target.value)} className="input !w-auto !py-2" />
        </div>
      </div>

      {g.devoluciones.length > 0 && (
        <div className="mb-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
          <p className="font-display text-xl font-bold uppercase text-amber-800 flex items-center gap-2"><AlertTriangle size={18} /> Señas para devolver</p>
          {g.devoluciones.map(d => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm">
              <span>{d.nombre} · {d.fecha} {d.hora} · <b>{$(d.cobrado)}</b>{d.telefono ? ` · ${d.telefono}` : ''}</span>
              <span className="flex gap-3">
                {!!d.por_mp && <button onClick={async () => { try { await post(`/admin/reservas/${d.id}/devolver-mp`); toast('Seña devuelta por Mercado Pago') } catch (e) { toast(e.message, true) } cargar() }} className="text-amber-800 font-semibold underline">Devolver por Mercado Pago</button>}
                <button onClick={async () => { await post(`/admin/reservas/${d.id}/devuelta`); toast('Marcada como devuelta'); cargar() }} className="text-amber-800 font-semibold underline">Ya la devolví</button>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="tarjeta overflow-x-auto">
        <table className="w-full border-collapse min-w-[520px]" aria-label="Grilla de canchas">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white p-3 text-left etiqueta">Hora</th>
              {g.canchas.map(k => <th key={k.id} className="p-3 text-left"><div className="font-display text-xl font-extrabold uppercase text-cancha-800 leading-none">{k.nombre}</div><div className="text-xs text-cancha-400 font-normal">{DEPORTE[k.deporte]}{k.techada ? ' · techada' : ''}</div></th>)}
            </tr>
          </thead>
          <tbody>
            {horas.map(hora => (
              <tr key={hora} className="border-t border-cancha-50">
                <td className="sticky left-0 z-10 bg-white p-3 font-display text-2xl font-extrabold text-cancha-700">{hora}</td>
                {g.canchas.map(k => {
                  const r = reservaEn(k.id, hora);
                  const t = k.turnos.find(x => x.hora === hora);
                  if (r) { const [OI, ol] = ORIGEN[r.origen] || ORIGEN.online; return (
                    <td key={k.id} className="p-1.5">
                      <button onClick={() => setAbierta(r)} data-celda={`${k.id}-${hora}`} className={`w-full rounded-xl p-2 text-left ${COLOR[r.estado]}`}>
                        <div className="font-bold truncate flex items-center gap-1"><OI size={13} aria-label={ol} />{r.nombre}</div>
                        <div className="text-xs opacity-90" data-testid="celda-saldo">{ESTADO[r.estado]} · {aCobrarDe(r) <= 0 ? 'pagado' : `debe ${$(aCobrarDe(r))}`}</div>
                      </button>
                    </td>
                  ) }
                  const pasado = !t?.libre;
                  return (
                    <td key={k.id} className="p-1.5">
                      <button disabled={pasado} onClick={() => setNueva({ cancha: k, hora, precio: t.precio })} data-celda={`${k.id}-${hora}`}
                        className="w-full rounded-xl border-2 border-dashed border-cancha-100 p-2 text-cancha-300 hover:border-pelota-500 hover:bg-pelota-400/20 hover:text-cancha-800 disabled:opacity-40 disabled:hover:bg-transparent flex items-center justify-between">
                        <span className="text-xs">{$(t?.precio)}</span>{!pasado && <Plus size={16} />}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-cancha-500">{Object.entries(ESTADO).map(([k, l]) => <span key={k} className="flex items-center gap-1"><span className={`h-3 w-3 rounded ${COLOR[k].split(' ')[0]}`} />{l}</span>)}</div>

      {nueva && <NuevaReserva nueva={nueva} fecha={fecha} cerrar={() => setNueva(null)} listo={() => { setNueva(null); toast('Reserva cargada'); cargar() }} toast={toast} />}
      {g.canceladas?.length > 0 && (
        <section className="tarjeta mt-4 p-4" aria-label="Canceladas del día">
          <p className="font-display text-xl font-bold uppercase text-cancha-800 flex items-center gap-2"><XCircle size={18} className="text-red-500" /> Canceladas del día</p>
          {g.canceladas.map(x => { const [txt, cls] = SENA_CANCELADA[x.sena]; return (
            <div key={x.id} data-cancelada={x.nombre} className="flex flex-wrap items-center justify-between gap-2 border-t border-cancha-50 py-2 text-sm first:border-0">
              <span><b>{x.hora}</b> · {x.cancha} · {x.nombre}{x.telefono ? ` · ${x.telefono}` : ''} <span className="text-cancha-500">· {QUIEN_CANCELO[x.quien]}</span></span>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${cls}`}>{txt}{x.monto > 0 ? ` · ${$(x.monto)}` : ''}</span>
            </div>
          ) })}
        </section>
      )}

      {abierta && <DetalleReserva r={abierta} productos={productos} cerrar={() => setAbierta(null)} recargar={cargar} toast={toast} />}
    </div>
  );
}

function Hoja({ titulo, cerrar, children }) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-cancha-950/50" role="dialog" aria-label={titulo} onClick={cerrar}>
      <div onClick={e => e.stopPropagation()} className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between mb-4"><h2 className="text-3xl text-cancha-800 leading-none">{titulo}</h2><button aria-label="Cerrar" onClick={cerrar}><X /></button></div>
        {children}
      </div>
    </div>
  );
}

function NuevaReserva({ nueva, fecha, cerrar, listo, toast }) {
  const [f, setF] = useState({ nombre: '', telefono: '' });
  const guardar = async (e) => {
    e.preventDefault();
    try { await post('/admin/reservas', { cancha_id: nueva.cancha.id, fecha, hora: nueva.hora, ...f }); listo() } catch (err) { toast(err.message, true) }
  };
  return (
    <Hoja titulo="Nueva reserva" cerrar={cerrar}>
      <p className="text-cancha-600 mb-4">{nueva.cancha.nombre} · <b>{nueva.hora}</b> · {$(nueva.precio)}</p>
      <form onSubmit={guardar} className="space-y-3">
        <input required className="input" placeholder="Nombre" aria-label="Nombre del jugador" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} />
        <input className="input" placeholder="WhatsApp (opcional)" aria-label="WhatsApp del jugador" value={f.telefono} onChange={e => setF({ ...f, telefono: e.target.value })} />
        <button className="btn-pelota w-full">Guardar reserva</button>
      </form>
    </Hoja>
  );
}

function DetalleReserva({ r, productos, cerrar, recargar, toast }) {
  const [prod, setProd] = useState(productos[0]?.id || '');
  const [cant, setCant] = useState(1);
  const aCobrar = aCobrarDe(r);
  const accion = (fn, ok) => async () => { try { await fn(); toast(ok); recargar() } catch (e) { toast(e.message, true) } };
  return (
    <Hoja titulo={r.nombre} cerrar={cerrar}>
      <p className="text-cancha-600">{r.hora_txt} · {ESTADO[r.estado]} · {ORIGEN[r.origen]?.[1]}</p>
      {r.telefono && <a className="mt-1 inline-flex items-center gap-1 text-cesped-600 font-semibold" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${r.telefono.startsWith('54') ? r.telefono : '549' + r.telefono}`}><MessageCircle size={16} /> {r.telefono}</a>}
      {r.nota && <p className="mt-2 text-sm text-amber-700">{r.nota}</p>}
      <dl className="mt-4 rounded-2xl bg-cancha-50 p-4 space-y-1">
        <div className="flex justify-between"><dt>Turno{r.extras.some(e => e.incluido) ? ' + extras reservados' : ''}</dt><dd>{$(r.precio)}</dd></div>
        {r.extras.map(e => <div key={e.id} className="flex justify-between text-sm text-cancha-600"><dt>{e.cantidad} × {e.descripcion}{e.incluido ? ' (en la reserva)' : ''}</dt><dd className="flex items-center gap-2">{$(e.cantidad * e.precio_unit)}
          {!e.pagado && !e.incluido && <button aria-label={`Quitar ${e.descripcion}`} onClick={accion(() => del(`/admin/ventas/${e.id}`), 'Quitado')}><X size={14} /></button>}</dd></div>)}
        <div className="flex justify-between text-cesped-600"><dt>Ya pagó</dt><dd data-testid="cobrado">{$(r.cobrado)}</dd></div>
        <div className="flex justify-between text-xl border-t border-cancha-100 pt-2 font-display font-extrabold uppercase"><dt>A cobrar</dt><dd data-testid="a-cobrar">{$(aCobrar)}</dd></div>
      </dl>

      {productos.length > 0 && r.estado !== 'ausente' && (
        <div className="mt-4">
          <p className="etiqueta mb-2">Sumar a la cuenta</p>
          <div className="flex gap-2">
            <select aria-label="Producto" value={prod} onChange={e => setProd(e.target.value)} className="input !py-2 flex-1 min-w-0">{productos.map(p => <option key={p.id} value={p.id}>{p.nombre} · {$(p.precio)}</option>)}</select>
            <input aria-label="Cantidad" type="number" min="1" max="50" value={cant} onChange={e => setCant(e.target.value)} className="input !py-2 !w-16" />
            <button onClick={accion(() => post('/admin/ventas', { producto_id: Number(prod), cantidad: Number(cant), reserva_id: r.id }), 'Agregado')} className="btn-azul !px-4" aria-label="Agregar producto"><Plus /></button>
          </div>
        </div>
      )}
      <div className="mt-6 grid gap-2">
        {aCobrar > 0 && r.estado !== 'ausente' && <button onClick={accion(() => post(`/admin/reservas/${r.id}/cobrar`), 'Cobrado')} className="btn-pelota">Cobrar {$(aCobrar)}</button>}
        {r.estado === 'confirmada' && aCobrar === 0 && <button onClick={accion(() => patch(`/admin/reservas/${r.id}`, { estado: 'jugada' }), 'Marcada como jugada')} className="btn-azul">Marcar jugada</button>}
        {['confirmada', 'pendiente_pago'].includes(r.estado) && <button onClick={accion(() => patch(`/admin/reservas/${r.id}`, { estado: 'ausente' }), 'Marcado ausente')} className="btn-borde">No vino (ausente)</button>}
        {['jugada', 'ausente'].includes(r.estado) && <button onClick={accion(() => patch(`/admin/reservas/${r.id}`, { estado: 'confirmada' }), 'Reabierta')} className="btn-borde">Deshacer</button>}
        <button onClick={() => { if (window.confirm('¿Cancelar esta reserva? El turno queda libre' + (r.cobrado > 0 ? ' y la seña se le devuelve sola por Mercado Pago.' : '.'))) patch(`/admin/reservas/${r.id}`, { estado: 'cancelada' }).then(x => { const d = x.devolucion; cerrar(); recargar();
          if (!d) toast('Reserva cancelada'); else if (d.devuelta) toast('Reserva cancelada · seña devuelta por Mercado Pago'); else toast(`Reserva cancelada. ${d.motivo}: quedó en "Señas para devolver".`, true) }).catch(e => toast(e.message, true)) }} className="text-red-600 font-semibold py-2">Cancelar reserva</button>
      </div>
    </Hoja>
  );
}
