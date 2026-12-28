import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutGrid, Repeat, Wallet, Settings, LogOut, Building2 } from 'lucide-react';
import { get, post } from '../api';
import { Logo, Cargando } from '../ui';
import Grilla from './Grilla';
import Fijos from './Fijos';
import Caja from './Caja';
import Config from './Config';
import Complejos from './Complejos';

const TABS_DUENO = [['grilla', 'Grilla', LayoutGrid], ['fijos', 'Fijos', Repeat], ['caja', 'Caja', Wallet], ['config', 'Club', Settings]];

export default function Panel() {
  const nav = useNavigate();
  const [yo, setYo] = useState(null);
  const [tab, setTab] = useState('grilla');
  const [aviso, setAviso] = useState(null);
  const toast = useCallback((t, error = false) => { const id = Math.random(); setAviso({ t, error, id }); setTimeout(() => setAviso(a => (a?.id === id ? null : a)), 2800) }, []); // cada aviso borra solo el suyo
  useEffect(() => { get('/yo').then(setYo).catch(() => nav('/login')) }, [nav]);
  const salir = async () => { await post('/logout'); nav('/login') };
  if (!yo) return <Cargando />;
  const tabs = yo.rol === 'SUPERADMIN' ? [['complejos', 'Clubes', Building2]] : TABS_DUENO;
  const actual = yo.rol === 'SUPERADMIN' ? 'complejos' : tab;

  return (
    <div className="min-h-screen md:pl-60 pb-24 md:pb-0">
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col fondo-cancha text-white p-5">
        <Logo claro />
        <nav className="mt-10 space-y-1">
          {tabs.map(([k, l, I]) => <button key={k} onClick={() => setTab(k)} title={l} className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 font-display text-xl font-bold uppercase ${actual === k ? 'bg-pelota-400 text-cancha-950' : 'hover:bg-white/10'}`}><I size={20} /> {l}</button>)}
        </nav>
        <div className="mt-auto text-sm text-white/70 break-all">{yo.email}</div>
        <button onClick={salir} className="mt-3 flex items-center gap-2 text-white/80 hover:text-white"><LogOut size={16} /> Salir</button>
      </aside>
      <header className="md:hidden fondo-cancha px-4 py-3 flex items-center justify-between"><Logo claro /><button onClick={salir} aria-label="Salir" className="text-white"><LogOut /></button></header>

      <main className="p-4 md:p-8 max-w-6xl">
        {actual === 'grilla' && <Grilla toast={toast} />}
        {actual === 'fijos' && <Fijos toast={toast} />}
        {actual === 'caja' && <Caja toast={toast} />}
        {actual === 'config' && <Config toast={toast} />}
        {actual === 'complejos' && <Complejos toast={toast} />}
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-cancha-900 grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map(([k, l, I]) => <button key={k} onClick={() => setTab(k)} className={`flex flex-col items-center py-2 font-display font-bold uppercase text-sm ${actual === k ? 'text-pelota-400' : 'text-white/70'}`}><I size={20} />{l}</button>)}
      </nav>
      {aviso && <div role="status" className={`fixed z-50 bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 rounded-xl px-5 py-3 font-semibold shadow-xl ${aviso.error ? 'bg-red-600 text-white' : 'bg-cancha-900 text-pelota-400'}`}>{aviso.t}</div>}
    </div>
  );
}

// helpers para formularios del panel
export const conAviso = (toast, fn, ok) => async (...a) => { try { await fn(...a); if (ok) toast(ok) } catch (e) { toast(e.message, true); throw e } };
