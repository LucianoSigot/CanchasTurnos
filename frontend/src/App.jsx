import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Landing from './pages/Landing';
import Legal from './pages/Legal';
import Complejo from './pages/Complejo';
import Reserva from './pages/Reserva';
import Login from './pages/Login';
import Panel from './admin/Panel';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/terminos" element={<Legal tipo="terminos" />} /><Route path="/privacidad" element={<Legal tipo="privacidad" />} />
        <Route path="/admin" element={<Panel />} />
        <Route path="/reserva/:token" element={<Reserva />} />
        <Route path="/:slug" element={<Complejo />} />
      </Routes>
    </BrowserRouter>
  );
}
