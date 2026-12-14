const express = require('express');
const path = require('path');

const app = express();
const port = Number(process.env.PORT || 3000);

// Registro de peticiones y códigos de respuesta.
app.use((req, res, next) => {
  res.on('finish', () => {
    console.log(`${req.method} ${req.path} ${res.statusCode}`);
  });
  next();
});

app.use(express.urlencoded({ extended: false, limit: '8kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Escapar texto antes de insertarlo en HTML.
function escapeHtml(text) {
  return text.replace(/&/g, '&amp;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

app.post('/saludo', (req, res) => {
  const nombre = typeof req.body.nombre === 'string'
    ? req.body.nombre.trim() : '';
  const valido = nombre.length > 0 && nombre.length <= 60;
  const mensaje = valido
    ? `¡Bienvenido/a, ${escapeHtml(nombre)}!`
    : 'Introduce un nombre de entre 1 y 60 caracteres.';

  res.status(valido ? 200 : 400).send(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Welcome App</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <main class="card">
    <p class="tag">F3 | DAW</p>
    <h1>${mensaje}</h1>
    <p>${valido ? 'Petición procesada por Express.' : 'Revisa el nombre.'}</p>
    <a class="button" href="/">Volver</a>
  </main>
</body>
</html>`);
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'node' });
});

app.get('/headers', (req, res) => {
  res.json({
    host: req.get('host') || null,
    'x-real-ip': req.get('x-real-ip') || null,
    'x-forwarded-for': req.get('x-forwarded-for') || null,
    'x-forwarded-proto': req.get('x-forwarded-proto') || null
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Escuchando en ${port}`);
});