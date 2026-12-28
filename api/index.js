// Vercel: todas las rutas /api/* llegan a esta función y las atiende el mismo Express del backend.
// La base es Postgres (Neon) vía DATABASE_URL; las tareas diarias las dispara Vercel Cron (/api/cron/mantenimiento).
module.exports = require('../backend/server').app;
