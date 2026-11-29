'use strict';

const express = require('express');
const http = require('http');
const webpush = require('web-push');
const { ExpressPeerServer } = require('peer');

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT || 3000);
const origins = (process.env.CORS_ORIGIN || 'https://laloma729.github.io')
  .split(',').map(value => value.trim()).filter(Boolean);

app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (!origin || origins.includes(origin)) {
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'false');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  } else if (req.path !== '/ping' && req.path !== '/') {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '1mb' }));

// Las suscripciones viven en memoria: en el plan gratuito de Render pueden
// perderse cuando el servicio se reinicia o vuelve a desplegarse.
const subscriptions = new Map();

const vapidPublic = process.env.VAPID_PUBLIC_KEY || '';
const vapidPrivate = process.env.VAPID_PRIVATE_KEY || '';
const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
const pushReady = Boolean(vapidPublic && vapidPrivate);

if (pushReady) {
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
}

const peerServer = ExpressPeerServer(server, {
  path: '/',
  proxied: true,
  allow_discovery: false,
  corsOptions: { origin: origins }
});
app.use('/peerjs', peerServer);

function validCode(code) {
  return typeof code === 'string' && /^[A-Z0-9]{6}$/.test(code);
}

app.get('/', (_req, res) => {
  res.json({ name: 'FamiVoz Server', status: 'ok', peerPath: '/peerjs', pushReady });
});

app.get('/ping', (_req, res) => {
  res.status(200).json({ ok: true, time: new Date().toISOString() });
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, peer: true, pushReady, subscriptions: subscriptions.size });
});

app.post('/subscribe', (req, res) => {
  const { code, subscription } = req.body || {};
  if (!validCode(code) || !subscription || typeof subscription.endpoint !== 'string' ||
      !subscription.keys || typeof subscription.keys.p256dh !== 'string' ||
      typeof subscription.keys.auth !== 'string') {
    return res.status(400).json({ error: 'Código o suscripción no válidos' });
  }
  const current = subscriptions.get(code) || [];
  const filtered = current.filter(item => item.endpoint !== subscription.endpoint);
  filtered.push(subscription);
  subscriptions.set(code, filtered);
  return res.status(201).json({ ok: true });
});

app.post('/notify', async (req, res) => {
  const { code, title, body, url, data } = req.body || {};
  if (!validCode(code)) return res.status(400).json({ error: 'Código no válido' });
  if (!pushReady) return res.status(503).json({ error: 'Notificaciones no configuradas: faltan claves VAPID' });

  const targets = subscriptions.get(code) || [];
  if (!targets.length) return res.json({ ok: true, sent: 0, message: 'El usuario aún no tiene suscripción' });

  const payload = JSON.stringify({
    title: typeof title === 'string' ? title.slice(0, 80) : 'FamiVoz',
    body: typeof body === 'string' ? body.slice(0, 180) : 'Tienes una nueva notificación',
    url: typeof url === 'string' && url.startsWith('/') ? url : '/',
    data: data && typeof data === 'object' ? data : {}
  });

  const results = await Promise.allSettled(targets.map(subscription =>
    webpush.sendNotification(subscription, payload)
  ));
  const valid = targets.filter((_item, index) => {
    const result = results[index];
    return !(result.status === 'rejected' && result.reason && result.reason.statusCode === 410);
  });
  subscriptions.set(code, valid);
  const sent = results.filter(result => result.status === 'fulfilled').length;
  return res.json({ ok: true, sent, failed: results.length - sent });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`FamiVoz server escuchando en el puerto ${PORT}`);
  console.log(`Origen(es) web permitidos: ${origins.join(', ')}`);
});
