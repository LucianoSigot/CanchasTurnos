import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post } from '../api';
import { Logo } from '../ui';

export default function Login() {
  const nav = useNavigate();
  const [f, setF] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const entrar = async (e) => {
    e.preventDefault(); setCargando(true); setError('');
    try { await post('/login', f); nav('/admin') } catch (err) { setError(err.message); setCargando(false) }
  };
  return (
    <div className="min-h-screen fondo-cancha grid place-items-center p-4">
      <form onSubmit={entrar} className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-2xl">
        <Logo />
        <h1 className="mt-6 text-4xl text-cancha-800">Panel del club</h1>
        <p className="text-cancha-500 mb-5">Grilla, turnos fijos y caja.</p>
        <div className="space-y-3">
          <input className="input" type="email" placeholder="Email" aria-label="Email" autoComplete="username" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required />
          <input className="input" type="password" placeholder="Contraseña" aria-label="Contraseña" autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required />
        </div>
        {error && <p className="mt-3 text-red-600 font-semibold text-sm">{error}</p>}
        <button disabled={cargando} className="btn-pelota w-full mt-5">{cargando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
