// Horarios, precios por franja y utilidades de fecha (hora de Argentina).
const TZ = 'America/Argentina/Buenos_Aires';

function ahoraArg() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = (t) => p.find(x => x.type === t).value;
  return { fecha: `${g('year')}-${g('month')}-${g('day')}`, min: Number(g('hour')) * 60 + Number(g('minute')) };
}
const sumarDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) };
const diaSemana = (f) => new Date(f + 'T12:00:00Z').getUTCDay(); // 0 = domingo
const esFinde = (f) => [0, 6].includes(diaSemana(f));
const fechaValida = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(new Date(f + 'T12:00:00Z')) && new Date(f + 'T12:00:00Z').toISOString().slice(0, 10) === f;
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const aMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m };
const yaPaso = (fecha, hora) => { const a = ahoraArg(); return fecha < a.fecha || (fecha === a.fecha && hora <= a.min) };

// turnos del día según apertura/cierre/duración del complejo (todos alineados, así nunca se pisan)
function slots(c) {
  const r = [];
  for (let m = c.apertura; m + c.duracion <= c.cierre; m += c.duracion) r.push(m);
  return r;
}
// precio: tarifa de la cancha > tarifa general > precio base. La franja se elige por la hora de inicio.
function precio(tarifas, c, cancha_id, fecha, hora) {
  const dias = esFinde(fecha) ? 'finde' : 'semana';
  const enFranja = (t) => t.dias === dias && hora >= t.desde && hora < t.hasta;
  const t = tarifas.find(x => x.cancha_id === cancha_id && enFranja(x)) || tarifas.find(x => x.cancha_id == null && enFranja(x));
  return t ? t.precio : c.precio_base;
}
const senaDe = (total, pct) => Math.round((total * pct) / 100 / 100) * 100; // redondeada a $100

module.exports = { ahoraArg, sumarDias, diaSemana, esFinde, fechaValida, hhmm, aMin, yaPaso, slots, precio, senaDe };
