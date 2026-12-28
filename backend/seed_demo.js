// Crea (o regenera) los complejos demo /demo-padel (seña online con MP) y /demo-futbol (sin seña) + el SuperAdmin.
// Uso: node seed_demo.js
// ENV_FILE permite usar otro archivo (ej.: ENV_FILE=.env.produccion node seed_demo.js para cargar la base de Neon)
require('dotenv').config({ path: process.env.ENV_FILE || '.env' });
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('./db');
const L = require('./logica');
const { cifrarTexto } = require('./cripto');
const tok = () => crypto.randomBytes(18).toString('base64url');

const DEMOS = [
  { slug: 'demo-padel', nombre: 'Pádel Demo Club', direccion: 'Av. del Deporte 450', deporte: 'padel', duracion: 90, mp: 'TEST-demo-padel-token', sena: 30,
    canchas: [['Cancha 1 · Central', 1], ['Cancha 2', 1], ['Cancha 3', 0], ['Cancha 4', 0]],
    tarifas: [['semana', 480, 1080, 24000], ['semana', 1080, 1440, 34000], ['finde', 480, 1440, 30000]],
    productos: [['Alquiler de paleta', 4000, 'alquiler'], ['Tubo de pelotas', 7000, 'alquiler'], ['Agua 500ml', 1500, 'bebida'], ['Gatorade', 2800, 'bebida'], ['Cerveza', 3000, 'bebida']] },
  { slug: 'demo-futbol', nombre: 'Fútbol 5 Demo', direccion: 'Ruta 7 km 3', deporte: 'futbol5', duracion: 60, mp: null, sena: 0,
    canchas: [['Cancha A', 0], ['Cancha B', 0], ['Cancha C · techada', 1]],
    tarifas: [['semana', 480, 1080, 35000], ['semana', 1080, 1440, 48000], ['finde', 480, 1440, 45000]],
    productos: [['Pechera (x10)', 3000, 'alquiler'], ['Agua 500ml', 1500, 'bebida'], ['Gatorade', 2800, 'bebida']] },
];
const JUGADORES = ['Martín López', 'Sofía Herrera', 'Nico Fernández', 'Juli Acosta', 'Tomás Ruiz', 'Caro Medina', 'Fede Ríos', 'Agus Peralta'];

(async () => {
  await db.listo;
  const sa = (process.env.SUPERADMIN_EMAIL || 'admin@canchas.local').toLowerCase();
  if (!(await db.get('SELECT id FROM usuarios WHERE email = ?', [sa]))) {
    const s = await db.get("SELECT id FROM complejos WHERE slug = 'saas-admin'");
    await db.run("INSERT INTO usuarios (complejo_id, email, password_hash, rol) VALUES (?, ?, ?, 'SUPERADMIN')", [s.id, sa, await bcrypt.hash(process.env.SUPERADMIN_PASSWORD || 'Admin-2026!', 10)]);
    console.log('✅ SuperAdmin:', sa);
  }
  const hash = await bcrypt.hash('demo1234', 10);
  const hoy = L.ahoraArg().fecha;
  for (const D of DEMOS) {
    const vieja = await db.get('SELECT id FROM complejos WHERE slug = ?', [D.slug]);
    if (vieja) await db.run('DELETE FROM complejos WHERE id = ?', [vieja.id]); // borra en cascada
    // el token de la demo es FALSO: solo sirve con el Mercado Pago simulado (MP_API_BASE). En producción la demo va sin seña online.
    const mpDemo = process.env.MP_API_BASE ? D.mp : null;
    await db.tx(async (t) => {
      const c = (await t.run(`INSERT INTO complejos (nombre, slug, direccion, whatsapp, apertura, cierre, duracion, sena_pct, mp_token, precio_base, plan)
        VALUES (?, ?, ?, '5492657000000', 480, 1440, ?, ?, ?, 25000, 'club')`, [D.nombre, D.slug, D.direccion, D.duracion, D.sena, mpDemo ? cifrarTexto(mpDemo) : null])).lastID;
      await t.run("INSERT INTO usuarios (complejo_id, email, password_hash, rol) VALUES (?, ?, ?, 'OWNER')", [c, `${D.slug}@canchas.local`, hash]);
      const canchas = [];
      for (const [i, [n, techada]] of D.canchas.entries()) canchas.push((await t.run('INSERT INTO canchas (complejo_id, nombre, deporte, techada, orden) VALUES (?, ?, ?, ?, ?)', [c, n, D.deporte, techada, i + 1])).lastID);
      for (const [dias, desde, hasta, precio] of D.tarifas) await t.run('INSERT INTO tarifas (complejo_id, dias, desde, hasta, precio) VALUES (?, ?, ?, ?, ?)', [c, dias, desde, hasta, precio]);
      const prods = [];
      for (const [n, p, tipo] of D.productos) prods.push({ id: (await t.run('INSERT INTO productos (complejo_id, nombre, precio, tipo) VALUES (?, ?, ?, ?)', [c, n, p, tipo])).lastID, n, p, tipo });
      const comp = { apertura: 480, cierre: 1440, duracion: D.duracion, precio_base: 25000 };
      const tarifas = D.tarifas.map(([dias, desde, hasta, precio]) => ({ cancha_id: null, dias, desde, hasta, precio }));
      const slots = L.slots(comp);
      let k = 0;
      // historial de 3 semanas (jugadas/ausentes, cobradas, con bebidas) + agenda de hoy y mañana
      for (let d = -21; d <= 1; d++) {
        const f = L.sumarDias(hoy, d);
        for (const [ci, cancha] of canchas.entries()) for (const [si, m] of slots.entries()) {
          if ((si * 7 + ci * 3 + d * 5 + k) % 4 !== 0) continue;   // ~25% de ocupación, más de noche
          if (m < 1020 && (si + d) % 3) continue;
          k++;
          if (d >= 0 && L.yaPaso(f, m)) continue;
          const precio = L.precio(tarifas, comp, cancha, f, m);
          const futuro = d >= 0;
          const estado = futuro ? 'confirmada' : (k % 11 === 0 ? 'ausente' : 'jugada');
          const sena = D.sena ? L.senaDe(precio, D.sena) : 0;
          const cobrado = estado === 'jugada' ? precio : sena && k % 2 ? sena : 0;
          const r = await t.run(`INSERT INTO reservas (complejo_id, cancha_id, fecha, hora, duracion, nombre, telefono, precio, sena, cobrado, estado, origen, token, mp_payment_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [c, cancha, f, m, D.duracion, JUGADORES[k % 8], '2657' + (500000 + k % 8), precio, cobrado ? sena : 0, cobrado, estado,
            k % 3 ? 'online' : 'mostrador', tok(), sena && cobrado && k % 2 ? `demo-${D.slug}-${k}` : null]);
          if (estado === 'jugada' && k % 2 === 0) {
            const b = prods.find(x => x.tipo === 'bebida');
            await t.run('INSERT INTO ventas (complejo_id, reserva_id, producto_id, descripcion, cantidad, precio_unit, pagado, fecha) VALUES (?, ?, ?, ?, ?, ?, 1, ?)', [c, r.lastID, b.id, b.n, 1 + k % 3, b.p, f]);
            await t.run('UPDATE reservas SET cobrado = cobrado + ? WHERE id = ?', [(1 + k % 3) * b.p, r.lastID]);
          }
        }
      }
      // turnos fijos: martes y jueves 20:00 en la cancha 1
      for (const [dia, nombre] of [[2, 'Los del martes'], [4, 'Grupo Jueves']]) {
        const hora = slots.find(m => m >= 1200) || slots[slots.length - 1];
        await t.run('INSERT INTO fijos (complejo_id, cancha_id, dia_semana, hora, nombre, telefono, desde) VALUES (?, ?, ?, ?, ?, ?, ?)', [c, canchas[0], dia, hora, nombre, '2657999000', hoy]);
      }
    });
    console.log(`✅ /${D.slug}  ·  dueño: ${D.slug}@canchas.local / demo1234${mpDemo ? '  ·  seña online (MP simulado)' : ''}`);
  }
  // genera las reservas de los turnos fijos
  await require('./server').mantenimiento();
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1) });
