import { useEffect, useState, useCallback } from 'react';
import { Trash2, Repeat, PauseCircle, PlayCircle } from 'lucide-react';
import { get, post, patch, del } from '../api';
import { DIAS, Cargando, hoyAR, sumarDias } from '../ui';

const aMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const fmtFecha = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });

export default function Fijos({ toast }) {
  const [lista, setLista] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [f, setF] = useState({ cancha_id: '', dia_semana: '2', hora: '', nombre: '', telefono: '' });
  const [resultado, setResultado] = useState(null);
  const cargar = useCallback(() => get('/admin/fijos').then(setLista).catch(e => toast(e.message, true)), [toast]);
  useEffect(() => { cargar(); get('/admin/config').then(d => { setCfg(d); setF(x => ({ ...x, cancha_id: d.canchas.find(k => k.activa)?.id || '' })) }) }, [cargar]);
  if (!lista || !cfg) return <Cargando />;
  const c = cfg.complejo, slots = [];
  for (let m = aMin(c.apertura); m + c.duracion <= (c.cierre === '24:00' ? 1440 : aMin(c.cierre)); m += c.duracion) slots.push(hhmm(m));

  const guardar = async (e) => {
    e.preventDefault();
    try {
      const r = await post('/admin/fijos', { ...f, cancha_id: Number(f.cancha_id), hora: f.hora || slots.at(-2) || slots[0] });
      setResultado(r); toast(`Turno fijo creado: ${r.creados} fechas agendadas`); setF({ ...f, nombre: '', telefono: '' }); cargar();
    } catch (err) { toast(err.message, true) }
  };
  const borrar = async (x) => {
    if (!window.confirm(`¿Dar de baja el turno fijo de ${x.nombre}? Se liberan sus próximas fechas.`)) return;
    try { await del(`/admin/fijos/${x.id}`); toast('Turno fijo dado de baja'); cargar() } catch (err) { toast(err.message, true) }
  };
  return (
    <div className="grid lg:grid-cols-[380px_1fr] gap-6">
      <form onSubmit={guardar} className="tarjeta p-6 space-y-3 self-start" aria-label="Nuevo turno fijo">
        <h1 className="text-4xl text-cancha-800 leading-none flex items-center gap-2"><Repeat /> Turno fijo</h1>
        <p className="text-cancha-500 text-sm">Se agenda solo todas las semanas (próximas 8 semanas, y se renueva).</p>
        <select aria-label="Cancha" className="input" value={f.cancha_id} onChange={e => setF({ ...f, cancha_id: e.target.value })}>{cfg.canchas.filter(k => k.activa).map(k => <option key={k.id} value={k.id}>{k.nombre}</option>)}</select>
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="Día" className="input" value={f.dia_semana} onChange={e => setF({ ...f, dia_semana: e.target.value })}>{DIAS.map((d, i) => <option key={i} value={i}>{d}</option>)}</select>
          <select aria-label="Hora" className="input" value={f.hora || slots.at(-2) || ''} onChange={e => setF({ ...f, hora: e.target.value })}>{slots.map(s => <option key={s}>{s}</option>)}</select>
        </div>
        <input required className="input" placeholder="Nombre (ej: Grupo de los martes)" aria-label="Nombre del fijo" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} />
        <input className="input" placeholder="WhatsApp (opcional)" aria-label="WhatsApp del fijo" value={f.telefono} onChange={e => setF({ ...f, telefono: e.target.value })} />
        <button className="btn-pelota w-full">Crear turno fijo</button>
        {resultado?.choques?.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800" data-testid="choques">Ojo: estas fechas ya estaban ocupadas y no se agendaron: {resultado.choques.join(', ')}</p>}
      </form>
      <div>
        <p className="etiqueta mb-2">{lista.length} turnos fijos activos</p>
        <div className="grid sm:grid-cols-2 gap-3">
          {lista.map(x => <FijoCard key={x.id} x={x} toast={toast} cargar={cargar} borrar={borrar} />)}
        </div>
      </div>
    </div>
  );
}

// una tarjeta de turno fijo: se puede pausar entre dos fechas (inclusive) y reanudar a mano; la pausa vencida vuelve sola
function FijoCard({ x, toast, cargar, borrar }) {
  const hoy = hoyAR();
  const [pausando, setPausando] = useState(false);
  const [pausa, setPausa] = useState({ desde: hoy, hasta: sumarDias(hoy, 7) });
  const pausado = !!x.pausa_hasta && x.pausa_hasta >= hoy;
  const enCurso = pausado && x.pausa_desde <= hoy;
  const pausar = async (e) => {
    e.preventDefault();
    try {
      const r = await patch(`/admin/fijos/${x.id}/pausa`, pausa);
      const txt = r.liberados ? `Pausado: se liberaron ${r.liberados} turno${r.liberados > 1 ? 's' : ''}` : 'Pausado';
      toast(r.con_cobro ? `${txt}. ${r.con_cobro} ya cobrado${r.con_cobro > 1 ? 's' : ''}: revisalo${r.con_cobro > 1 ? 's' : ''} en la grilla` : txt);
      setPausando(false); cargar();
    } catch (err) { toast(err.message, true) }
  };
  const reanudar = async () => {
    try { const r = await post(`/admin/fijos/${x.id}/reanudar`); toast(`Turno reanudado: ${r.creados} fecha${r.creados === 1 ? '' : 's'} agendada${r.creados === 1 ? '' : 's'}`); cargar() } catch (err) { toast(err.message, true) }
  };
  return (
    <div className="tarjeta p-4" data-testid="fijo">
      <div className="flex items-center gap-4">
        <div className="rounded-xl bg-cancha-700 text-pelota-400 px-3 py-2 text-center font-display uppercase leading-tight"><div className="text-sm font-bold">{DIAS[x.dia_semana].slice(0, 3)}</div><div className="text-2xl font-extrabold">{x.hora}</div></div>
        <div className="min-w-0 flex-1"><div className="font-bold truncate">{x.nombre}</div><div className="text-sm text-cancha-500">{x.cancha}{x.telefono ? ` · ${x.telefono}` : ''}</div></div>
        <button aria-label={`Dar de baja ${x.nombre}`} onClick={() => borrar(x)} className="p-2 text-red-500"><Trash2 size={18} /></button>
      </div>
      {pausado && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800" data-testid="fijo-pausado">
          <span className="font-semibold">{enCurso ? 'Pausado' : 'Se pausa'} del {fmtFecha(x.pausa_desde)} al {fmtFecha(x.pausa_hasta)}</span>
          <button onClick={reanudar} className="inline-flex items-center gap-1 font-bold underline"><PlayCircle size={16} /> Reanudar ahora</button>
        </div>
      )}
      {!pausado && !pausando && (
        <button onClick={() => setPausando(true)} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-cancha-600 hover:text-cancha-800"><PauseCircle size={16} /> Pausar turno</button>
      )}
      {pausando && (
        <form onSubmit={pausar} className="mt-3 grid grid-cols-2 gap-2" aria-label={`Pausar ${x.nombre}`}>
          <label className="grid gap-1 text-xs font-semibold text-cancha-600">Desde<input type="date" required min={hoy} className="input !py-1.5" aria-label="Pausa desde" value={pausa.desde} onChange={e => setPausa({ ...pausa, desde: e.target.value, hasta: e.target.value > pausa.hasta ? e.target.value : pausa.hasta })} /></label>
          <label className="grid gap-1 text-xs font-semibold text-cancha-600">Hasta (incluido)<input type="date" required min={pausa.desde} className="input !py-1.5" aria-label="Pausa hasta" value={pausa.hasta} onChange={e => setPausa({ ...pausa, hasta: e.target.value })} /></label>
          <p className="col-span-2 text-xs text-cancha-500">Después de la fecha final vuelve a agendarse solo. Si la pausa es de un solo día, poné la misma fecha en los dos campos.</p>
          <div className="col-span-2 flex gap-2">
            <button className="btn-azul !py-1.5 !text-base flex-1">Confirmar pausa</button>
            <button type="button" onClick={() => setPausando(false)} className="btn-borde !py-1.5 !text-base">Cancelar</button>
          </div>
        </form>
      )}
    </div>
  );
}
