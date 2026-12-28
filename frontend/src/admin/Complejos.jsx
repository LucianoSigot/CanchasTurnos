import { useEffect, useState, useCallback } from 'react';
import { get, post, patch } from '../api';
import { Cargando, DEPORTE, hoyAR } from '../ui';

const PLANES = { basico: 'Básico (2 canchas)', club: 'Club (5 canchas)', grande: 'Complejo (ilimitado)' };

export default function Complejos({ toast }) {
  const [lista, setLista] = useState(null);
  const [f, setF] = useState({ nombre: '', slug: '', plan: 'club', deporte: 'padel', email: '', password: '' });
  const cargar = useCallback(() => get('/admin/complejos').then(setLista).catch(e => toast(e.message, true)), [toast]);
  useEffect(() => { cargar() }, [cargar]);
  const crear = async (e) => { e.preventDefault(); try { await post('/admin/complejos', f); toast('Club dado de alta'); setF({ ...f, nombre: '', slug: '', email: '', password: '' }); cargar() } catch (err) { toast(err.message, true) } };
  const cambiar = (c, body, ok) => async () => { try { await patch(`/admin/complejos/${c.id}`, body); toast(ok); cargar() } catch (err) { toast(err.message, true) } };
  if (!lista) return <Cargando />;
  return (
    <div className="space-y-6">
      <h1 className="text-5xl text-cancha-800">Clubes ({lista.length})</h1>
      <form onSubmit={crear} className="tarjeta p-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-3" aria-label="Nuevo club">
        <input required className="input" placeholder="Nombre del club" aria-label="Nombre del club" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value, slug: f.slug || '' })} />
        <input required className="input font-mono" placeholder="link-del-club" aria-label="Link" value={f.slug} onChange={e => setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
        <select aria-label="Plan" className="input" value={f.plan} onChange={e => setF({ ...f, plan: e.target.value })}>{Object.entries(PLANES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Deporte principal" className="input" value={f.deporte} onChange={e => setF({ ...f, deporte: e.target.value })}>{Object.entries(DEPORTE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input required type="email" className="input" placeholder="Email del dueño" aria-label="Email del dueño" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
        <input required type="password" className="input" placeholder="Contraseña inicial" aria-label="Contraseña inicial" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
        <button className="btn-pelota sm:col-span-2 lg:col-span-3">Dar de alta (con 2 canchas, tarifas y productos de ejemplo)</button>
      </form>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {lista.map(c => (
          <div key={c.id} className="tarjeta p-5" data-testid="club">
            <div className="flex justify-between gap-2"><h2 className="text-2xl text-cancha-800 leading-none">{c.nombre}</h2><span className={`text-xs font-bold rounded-full px-2 py-1 h-fit ${c.activo ? 'bg-cesped-500 text-white' : 'bg-red-500 text-white'}`}>{c.activo ? 'Activo' : 'Suspendido'}</span></div>
            <p className="text-sm text-cancha-500 font-mono">/{c.slug}</p>
            <p className="text-sm text-cancha-600 mt-1">{c.dueno} · {c.canchas} canchas</p>
            <Suscripcion key={c.id} c={c} toast={toast} cargar={cargar} />
            <div className="mt-3 flex gap-2">
              <select aria-label={`Plan de ${c.nombre}`} className="input !py-1.5 flex-1" value={c.plan} onChange={e => cambiar(c, { plan: e.target.value }, 'Plan actualizado')()}>{Object.entries(PLANES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <button onClick={cambiar(c, { activo: !c.activo }, c.activo ? 'Club suspendido' : 'Club activado')} className={c.activo ? 'btn !py-1.5 !text-base bg-red-100 text-red-700' : 'btn !py-1.5 !text-base bg-cesped-500 text-white'}>{c.activo ? 'Suspender' : 'Activar'}</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// fechas de suscripción del club: inicio y vencimiento (vacío = sin fecha)
function Suscripcion({ c, toast, cargar }) {
  const [f, setF] = useState({ desde: c.suscripcion_desde || '', vence: c.suscripcion_vence || '' });
  const cambio = f.desde !== (c.suscripcion_desde || '') || f.vence !== (c.suscripcion_vence || '');
  const vencida = !!c.suscripcion_vence && c.suscripcion_vence < hoyAR();
  const guardar = async () => {
    try { await patch(`/admin/complejos/${c.id}`, { suscripcion_desde: f.desde, suscripcion_vence: f.vence }); toast('Fechas de suscripción guardadas'); cargar() } catch (err) { toast(err.message, true) }
  };
  return (
    <div className="mt-3 rounded-xl bg-cancha-50 p-3 space-y-2" data-testid="suscripcion">
      <p className="text-xs font-bold uppercase text-cancha-500">Suscripción{vencida && <span className="ml-1 text-red-600">· vencida</span>}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs font-semibold text-cancha-600">Inicio<input type="date" className="input !py-1.5" aria-label={`Inicio de suscripción de ${c.nombre}`} value={f.desde} onChange={e => setF({ ...f, desde: e.target.value })} /></label>
        <label className="grid gap-1 text-xs font-semibold text-cancha-600">Vence<input type="date" className="input !py-1.5" aria-label={`Vencimiento de suscripción de ${c.nombre}`} value={f.vence} onChange={e => setF({ ...f, vence: e.target.value })} /></label>
      </div>
      {cambio && <button onClick={guardar} className="btn-azul !py-1.5 !text-base w-full">Guardar fechas</button>}
    </div>
  );
}
