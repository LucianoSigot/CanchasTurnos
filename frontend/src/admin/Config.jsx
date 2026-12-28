import { useEffect, useState, useCallback } from 'react';
import { Trash2, Plus, Copy, CheckCircle2, ExternalLink } from 'lucide-react';
import { get, post, patch, put, del } from '../api';
import { $, DEPORTE, Cargando, CanchaMini } from '../ui';

export default function Config({ toast }) {
  const [d, setD] = useState(null);
  const [c, setC] = useState(null);
  const [mp, setMp] = useState('');
  const [nc, setNc] = useState({ nombre: '', deporte: 'padel', techada: false });
  const [nt, setNt] = useState({ cancha_id: '', dias: 'semana', desde: '18:00', hasta: '24:00', precio: '' });
  const [np, setNp] = useState({ nombre: '', precio: '', tipo: 'bebida' });
  const cargar = useCallback(() => get('/admin/config').then(x => { setD(x); setC(x.complejo) }).catch(e => toast(e.message, true)), [toast]);
  useEffect(() => { cargar() }, [cargar]);
  const hacer = (fn, ok, despues) => async (e) => { e?.preventDefault?.(); try { await fn(); toast(ok); despues?.(); cargar() } catch (err) { toast(err.message, true) } };
  if (!d || !c) return <Cargando />;
  const link = `${d.frontend}/${c.slug}`;
  const activas = d.canchas.filter(k => k.activa);
  const campo = (k, l, props = {}) => <label className="grid gap-1 text-sm font-semibold text-cancha-600">{l}<input className="input" value={c[k] ?? ''} onChange={e => setC({ ...c, [k]: e.target.value })} {...props} /></label>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="etiqueta">Plan {c.plan}</p><h1 className="text-5xl text-cancha-800 leading-none">{c.nombre}</h1>
          {c.suscripcion_vence && <p className="mt-1 text-sm text-cancha-500">Suscripción vence el {new Date(c.suscripcion_vence + 'T12:00:00').toLocaleDateString('es-AR')}</p>}</div>
        <div className="flex gap-2">
          <button onClick={() => { navigator.clipboard?.writeText(link); toast('Link copiado') }} className="btn-borde !py-2"><Copy size={18} /> Copiar link</button>
          <a href={link} target="_blank" rel="noopener noreferrer" className="btn-azul !py-2"><ExternalLink size={18} /> Ver página</a>
        </div>
      </div>

      <form onSubmit={hacer(() => patch('/admin/complejo', { direccion: c.direccion || '', whatsapp: c.whatsapp || '', apertura: c.apertura, cierre: c.cierre === '24:00' ? 1440 : c.cierre,
        duracion: Number(c.duracion), sena_pct: Number(c.sena_pct), cancelacion_horas: Number(c.cancelacion_horas), precio_base: Number(c.precio_base) }), 'Datos guardados')} className="tarjeta p-6" aria-label="Datos del club">
        <p className="etiqueta mb-3">Datos y horarios</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {campo('direccion', 'Dirección')}{campo('whatsapp', 'WhatsApp del club', { placeholder: '5492657…' })}
          {campo('apertura', 'Abre', { type: 'time' })}{campo('cierre', 'Cierra', { placeholder: '24:00' })}
          <label className="grid gap-1 text-sm font-semibold text-cancha-600">Duración del turno<select className="input" value={c.duracion} onChange={e => setC({ ...c, duracion: e.target.value })}>{[60, 90, 120].map(m => <option key={m} value={m}>{m} minutos</option>)}</select></label>
          {campo('sena_pct', 'Seña (%)', { type: 'number', min: 0, max: 100 })}{campo('cancelacion_horas', 'Cancelación online hasta (hs antes)', { type: 'number', min: 0 })}{campo('precio_base', 'Precio base', { type: 'number', min: 0 })}
        </div>
        <button className="btn-pelota mt-4">Guardar</button>
      </form>

      <form onSubmit={hacer(() => patch('/admin/complejo', { mp_token: mp.trim() }), mp.trim() ? 'Mercado Pago conectado' : 'Mercado Pago desconectado', () => setMp(''))} className="tarjeta p-6" aria-label="Mercado Pago">
        <p className="etiqueta mb-1">Cobro de señas con Mercado Pago</p>
        <p className="text-sm text-cancha-500 mb-3">Pegá el <b>Access Token de producción</b> de tu cuenta (Mercado Pago → Tus integraciones → Credenciales). La plata de las señas entra directo a tu cuenta. Se guarda cifrado y nunca se muestra.</p>
        <p className={`mb-3 font-semibold flex items-center gap-1 ${c.mp_configurado ? 'text-cesped-600' : 'text-amber-600'}`} data-testid="mp-estado">{c.mp_configurado ? <><CheckCircle2 size={18} /> Conectado: los jugadores pagan la seña del {c.sena_pct}% al reservar</> : 'Sin conectar: las reservas se confirman sin seña'}</p>
        <div className="flex flex-col sm:flex-row gap-2"><input className="input" type="password" autoComplete="off" placeholder="APP_USR-…" aria-label="Access Token" value={mp} onChange={e => setMp(e.target.value)} /><button className="btn-azul shrink-0">{mp.trim() ? 'Conectar' : 'Desconectar'}</button></div>
      </form>

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="tarjeta p-6" aria-label="Canchas">
          <p className="etiqueta mb-3">Canchas ({activas.length}{c.limite_canchas ? ` de ${c.limite_canchas}` : ''})</p>
          {activas.map(k => <FilaCancha key={k.id} k={k} hacer={hacer} />)}
          <form onSubmit={hacer(() => post('/admin/canchas', nc), 'Cancha agregada', () => setNc({ ...nc, nombre: '' }))} className="mt-3 flex flex-wrap gap-2">
            <input required className="input !py-2 flex-1 min-w-[140px]" placeholder="Nueva cancha" aria-label="Nombre de la cancha nueva" value={nc.nombre} onChange={e => setNc({ ...nc, nombre: e.target.value })} />
            <select aria-label="Deporte" className="input !py-2 !w-auto" value={nc.deporte} onChange={e => setNc({ ...nc, deporte: e.target.value })}>{Object.entries(DEPORTE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={nc.techada} onChange={e => setNc({ ...nc, techada: e.target.checked })} /> Techada</label>
            <button className="btn-pelota !py-2 !px-3" aria-label="Agregar cancha"><Plus /></button>
          </form>
        </section>

        <section className="tarjeta p-6" aria-label="Tarifas">
          <p className="etiqueta mb-1">Precios por horario</p>
          <p className="text-sm text-cancha-500 mb-3">Fuera de estas franjas se cobra el precio base ({$(c.precio_base)}).</p>
          {d.tarifas.map(t => (
            <div key={t.id} className="flex items-center justify-between py-2 border-b border-cancha-50" data-testid="tarifa">
              <span><b>{t.dias === 'semana' ? 'Lun a vie' : 'Sáb y dom'}</b> {t.desde}–{t.hasta}{t.cancha_id ? ` · ${d.canchas.find(k => k.id === t.cancha_id)?.nombre}` : ''}</span>
              <span className="flex items-center gap-2"><b>{$(t.precio)}</b><button aria-label="Borrar tarifa" onClick={hacer(() => del(`/admin/tarifas/${t.id}`), 'Tarifa borrada')}><Trash2 size={16} className="text-red-500" /></button></span>
            </div>
          ))}
          <form onSubmit={hacer(() => post('/admin/tarifas', { ...nt, cancha_id: nt.cancha_id ? Number(nt.cancha_id) : null, hasta: nt.hasta === '24:00' ? 1440 : nt.hasta, precio: Number(nt.precio) }), 'Tarifa agregada', () => setNt({ ...nt, precio: '' }))} className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
            <select aria-label="Días de la tarifa" className="input !py-2" value={nt.dias} onChange={e => setNt({ ...nt, dias: e.target.value })}><option value="semana">Lun a vie</option><option value="finde">Sáb y dom</option></select>
            <input aria-label="Desde" className="input !py-2" type="time" value={nt.desde} onChange={e => setNt({ ...nt, desde: e.target.value })} />
            <input aria-label="Hasta" className="input !py-2" placeholder="24:00" value={nt.hasta} onChange={e => setNt({ ...nt, hasta: e.target.value })} />
            <select aria-label="Cancha de la tarifa" className="input !py-2" value={nt.cancha_id} onChange={e => setNt({ ...nt, cancha_id: e.target.value })}><option value="">Todas las canchas</option>{activas.map(k => <option key={k.id} value={k.id}>{k.nombre}</option>)}</select>
            <input required aria-label="Precio de la tarifa" className="input !py-2" type="number" min="0" placeholder="Precio" value={nt.precio} onChange={e => setNt({ ...nt, precio: e.target.value })} />
            <button className="btn-pelota !py-2">Agregar</button>
          </form>
        </section>
      </div>

      <section className="tarjeta p-6" aria-label="Productos">
        <p className="etiqueta mb-1">Bebidas y alquileres</p>
        <p className="text-sm text-cancha-500 mb-3">Los de tipo <b>alquiler</b> (paletas, pelotas) el jugador los puede sumar al reservar.</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {d.productos.map(p => (
            <div key={p.id} className="flex items-center justify-between rounded-xl bg-cancha-50 px-3 py-2" data-testid="producto">
              <span>{p.nombre} <span className="text-xs text-cancha-400">{p.tipo}</span></span>
              <span className="flex items-center gap-2"><b>{$(p.precio)}</b><button aria-label={`Borrar ${p.nombre}`} onClick={hacer(() => del(`/admin/productos/${p.id}`), 'Producto borrado')}><Trash2 size={15} className="text-red-500" /></button></span>
            </div>
          ))}
        </div>
        <form onSubmit={hacer(() => post('/admin/productos', { ...np, precio: Number(np.precio) }), 'Producto agregado', () => setNp({ ...np, nombre: '', precio: '' }))} className="mt-3 flex flex-wrap gap-2">
          <input required className="input !py-2 flex-1 min-w-[140px]" placeholder="Producto" aria-label="Nombre del producto" value={np.nombre} onChange={e => setNp({ ...np, nombre: e.target.value })} />
          <input required className="input !py-2 !w-28" type="number" min="0" placeholder="Precio" aria-label="Precio del producto" value={np.precio} onChange={e => setNp({ ...np, precio: e.target.value })} />
          <select aria-label="Tipo de producto" className="input !py-2 !w-auto" value={np.tipo} onChange={e => setNp({ ...np, tipo: e.target.value })}><option value="bebida">Bebida</option><option value="alquiler">Alquiler</option><option value="otro">Otro</option></select>
          <button className="btn-pelota !py-2 !px-3" aria-label="Agregar producto"><Plus /></button>
        </form>
      </section>
    </div>
  );
}

function FilaCancha({ k, hacer }) {
  const [e, setE] = useState({ nombre: k.nombre, deporte: k.deporte, techada: !!k.techada });
  const cambio = e.nombre !== k.nombre || e.deporte !== k.deporte || e.techada !== !!k.techada;
  return (
    <div className="flex flex-wrap items-center gap-2 py-2 border-b border-cancha-50" data-testid="cancha">
      <CanchaMini className="w-12" techada={e.techada} />
      <input aria-label={`Nombre de ${k.nombre}`} className="input !py-1.5 flex-1 min-w-[120px]" value={e.nombre} onChange={x => setE({ ...e, nombre: x.target.value })} />
      <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={e.techada} onChange={x => setE({ ...e, techada: x.target.checked })} /> Techada</label>
      {cambio && <button onClick={hacer(() => put(`/admin/canchas/${k.id}`, e), 'Cancha actualizada')} className="btn-azul !py-1.5 !px-3 !text-base">Guardar</button>}
      <button aria-label={`Dar de baja ${k.nombre}`} onClick={() => window.confirm(`¿Dar de baja ${k.nombre}?`) && hacer(() => del(`/admin/canchas/${k.id}`), 'Cancha dada de baja')()}><Trash2 size={16} className="text-red-500" /></button>
    </div>
  );
}
