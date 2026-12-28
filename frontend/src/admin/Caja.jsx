import { useEffect, useState, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { get, post } from '../api';
import { $, DEPORTE, sumarDias, hoyAR, Cargando } from '../ui';

const RANGOS = [['hoy', 'Hoy', 0], ['7', '7 días', 6], ['30', '30 días', 29]];

export default function Caja({ toast }) {
  const hoy = hoyAR();
  const [r, setR] = useState({ desde: hoy, hasta: hoy });
  const [d, setD] = useState(null);
  const [productos, setProductos] = useState([]);
  const [venta, setVenta] = useState({ producto_id: '', cantidad: 1 });
  const cargar = useCallback(() => get(`/admin/caja?desde=${r.desde}&hasta=${r.hasta}`).then(setD).catch(e => toast(e.message, true)), [r, toast]);
  useEffect(() => { cargar() }, [cargar]);
  useEffect(() => { get('/admin/config').then(c => { setProductos(c.productos); setVenta(v => ({ ...v, producto_id: c.productos.find(p => p.tipo === 'bebida')?.id || c.productos[0]?.id || '' })) }) }, []);
  const vender = async (e) => {
    e.preventDefault();
    try { await post('/admin/ventas', { producto_id: Number(venta.producto_id), cantidad: Number(venta.cantidad) }); toast('Venta registrada'); cargar() } catch (err) { toast(err.message, true) }
  };
  if (!d) return <Cargando />;
  const max = Math.max(...d.porCancha.map(k => k.cancha), 1);
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <h1 className="text-5xl text-cancha-800 leading-none">Caja</h1>
        <div className="flex flex-wrap gap-2">
          {RANGOS.map(([k, l, n]) => { const desde = sumarDias(hoy, -n); return <button key={k} onClick={() => setR({ desde, hasta: hoy })} className={r.desde === desde && r.hasta === hoy ? 'btn-azul !py-2' : 'btn-borde !py-2'}>{l}</button> })}
          <input type="date" aria-label="Desde" className="input !w-auto !py-2" value={r.desde} onChange={e => e.target.value && setR({ ...r, desde: e.target.value })} />
          <input type="date" aria-label="Hasta" className="input !w-auto !py-2" value={r.hasta} onChange={e => e.target.value && setR({ ...r, hasta: e.target.value })} />
        </div>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="rounded-2xl fondo-cancha text-white p-5"><p className="font-display uppercase font-bold text-pelota-400">Total cobrado</p><p className="font-display text-5xl font-extrabold" data-testid="caja-total">{$(d.total)}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Canchas</p><p className="font-display text-4xl font-extrabold text-cancha-800">{$(d.total_canchas)}</p></div>
        <div className="tarjeta p-5"><p className="etiqueta">Bebidas y alquileres</p><p className="font-display text-4xl font-extrabold text-cancha-800" data-testid="caja-extras">{$(d.total_extras)}</p><p className="text-sm text-cancha-500">{d.senas_online.n} señas online · {$(d.senas_online.s)}</p></div>
      </div>
      <div className="mt-5 grid lg:grid-cols-[1fr_340px] gap-5">
        <div className="tarjeta p-5">
          <p className="etiqueta mb-3">Por cancha</p>
          {d.porCancha.map(k => (
            <div key={k.id} className="py-2" data-testid="caja-cancha">
              <div className="flex justify-between"><span className="font-bold">{k.nombre} <span className="text-sm font-normal text-cancha-400">{DEPORTE[k.deporte]} · {k.turnos} turno{k.turnos === 1 ? "" : "s"}{k.ausentes ? ` · ${k.ausentes} ausentes` : ''}</span></span><b>{$(k.cancha)}</b></div>
              <div className="mt-1 h-3 rounded-full bg-cancha-50 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-cancha-500 to-pelota-400" style={{ width: `${(k.cancha / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
        <div className="space-y-5">
          <form onSubmit={vender} className="tarjeta p-5" aria-label="Venta de mostrador">
            <p className="etiqueta mb-2">Venta de mostrador</p>
            {/* el selector va en su propia fila: los nombres largos con precio no entran al lado de la cantidad */}
            <div className="space-y-2">
              <select aria-label="Producto a vender" className="input !py-2 w-full" value={venta.producto_id} onChange={e => setVenta({ ...venta, producto_id: e.target.value })}>{productos.map(p => <option key={p.id} value={p.id}>{p.nombre} · {$(p.precio)}</option>)}</select>
              <div className="flex gap-2">
                <label className="flex items-center gap-2 text-sm text-cancha-600">Cant.
                  <input aria-label="Cantidad vendida" type="number" min="1" className="input !py-2 !w-20" value={venta.cantidad} onChange={e => setVenta({ ...venta, cantidad: e.target.value })} />
                </label>
                <button className="btn-pelota !px-3 ml-auto" aria-label="Registrar venta"><Plus /></button>
              </div>
            </div>
          </form>
          <div className="tarjeta p-5">
            <p className="etiqueta mb-2">Extras vendidos</p>
            {d.extras.map(e => <div key={e.descripcion} className="flex justify-between py-1"><span>{e.cantidad} × {e.descripcion}</span><b>{$(e.total)}</b></div>)}
            {!d.extras.length && <p className="text-cancha-400 text-sm">Sin ventas en el período.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
