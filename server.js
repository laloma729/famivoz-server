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
app.set('trust proxy', 1);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !origins.includes(origin)) {
    if (req.path !== '/ping' && req.path !== '/') {
      return res.status(403).json({ error: 'Origen no autorizado' });
    }
  }
  if (origin && origins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '1mb' }));

// Limitador sencillo por IP para reducir abusos en las rutas públicas.
const limits = new Map();
function rateLimit({ windowMs = 5 * 60 * 1000, max = 60 } = {}) {
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    let entry = limits.get(key);
    if (!entry || now - entry.start > windowMs) {
      entry = { start: now, count: 0 };
      limits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ error: 'Demasiadas solicitudes. Inténtalo más tarde.' });
    }
    next();
  };
}

const vapidPublic = process.env.VAPID_PUBLIC_KEY || '';
const vapidPrivate = process.env.VAPID_PRIVATE_KEY || '';
const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
const pushReady = Boolean(vapidPublic && vapidPrivate);
if (pushReady) webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const databaseReady = Boolean(supabaseUrl && supabaseKey);
const memorySubscriptions = new Map();

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Supabase REST ${response.status}: ${detail.slice(0, 300)}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function saveSubscription(code, subscription) {
  if (!databaseReady) {
    const current = memorySubscriptions.get(code) || [];
    memorySubscriptions.set(code, [
      ...current.filter(item => item.endpoint !== subscription.endpoint),
      subscription
    ]);
    return;
  }
  await supabaseRequest('push_subscriptions?on_conflict=code%2Cendpoint', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ code, endpoint: subscription.endpoint, subscription })
  });
}

async function getSubscriptions(code) {
  if (!databaseReady) return (memorySubscriptions.get(code) || []).map((subscription, index) => ({ id: index, subscription }));
  return await supabaseRequest(
    `push_subscriptions?code=eq.${encodeURIComponent(code)}&select=id,subscription`
  );
}

async function removeSubscription(id, code) {
  if (!databaseReady) {
    const current = memorySubscriptions.get(code) || [];
    memorySubscriptions.set(code, current.filter((_item, index) => index !== id));
    return;
  }
  await supabaseRequest(`push_subscriptions?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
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
  res.json({
    name: 'JICAMAVI Server',
    status: 'ok',
    peerPath: '/peerjs',
    pushReady,
    subscriptionStorage: databaseReady ? 'supabase' : 'memory'
  });
});

app.get('/ping', (_req, res) => {
  res.status(200).json({ ok: true, time: new Date().toISOString() });
});

app.get('/health', async (_req, res) => {
  try {
    let count = 0;
    if (databaseReady) {
      const rows = await supabaseRequest('push_subscriptions?select=id');
      count = rows.length;
    } else {
      for (const items of memorySubscriptions.values()) count += items.length;
    }
    res.json({
      ok: true,
      peer: true,
      pushReady,
      subscriptionStorage: databaseReady ? 'supabase' : 'memory',
      subscriptions: count
    });
  } catch (error) {
    res.status(503).json({ ok: false, peer: true, pushReady, error: 'No se pudo consultar el almacenamiento de notificaciones' });
  }
});

app.post('/subscribe', rateLimit({ max: 12 }), async (req, res) => {
  const { code, subscription } = req.body || {};
  if (!validCode(code) || !subscription || typeof subscription.endpoint !== 'string' ||
      !subscription.keys || typeof subscription.keys.p256dh !== 'string' ||
      typeof subscription.keys.auth !== 'string') {
    return res.status(400).json({ error: 'Código o suscripción no válidos' });
  }
  try {
    await saveSubscription(code, subscription);
    return res.status(201).json({ ok: true, storage: databaseReady ? 'supabase' : 'memory' });
  } catch (error) {
    console.error('Error guardando suscripción:', error.message);
    return res.status(503).json({ error: 'No se pudo guardar la suscripción de notificaciones' });
  }
});

app.post('/notify', rateLimit({ max: 30 }), async (req, res) => {
  const { code, title, body, url, data } = req.body || {};
  if (!validCode(code)) return res.status(400).json({ error: 'Código no válido' });
  if (!pushReady) return res.status(503).json({ error: 'Faltan las claves VAPID en el servidor' });

  try {
    const targets = await getSubscriptions(code);
    if (!targets.length) return res.json({ ok: true, sent: 0, message: 'El usuario aún no tiene suscripción' });

    const payload = JSON.stringify({
      title: typeof title === 'string' ? title.slice(0, 80) : 'JICAMAVI',
      body: typeof body === 'string' ? body.slice(0, 180) : 'Tienes una nueva notificación',
      url: typeof url === 'string' && url.startsWith('/') ? url : '/',
      data: data && typeof data === 'object' ? data : {}
    });

    const results = await Promise.allSettled(targets.map(row =>
      webpush.sendNotification(row.subscription, payload)
    ));

    const expired = [];
    results.forEach((result, index) => {
      if (result.status === 'rejected' && result.reason && result.reason.statusCode === 410) {
        expired.push(removeSubscription(targets[index].id, code));
      }
    });
    await Promise.allSettled(expired);

    const sent = results.filter(result => result.status === 'fulfilled').length;
    return res.json({ ok: true, sent, failed: results.length - sent });
  } catch (error) {
    console.error('Error enviando notificación:', error.message);
    return res.status(503).json({ error: 'No se pudo procesar la notificación' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`JICAMAVI server escuchando en el puerto ${PORT}`);
  console.log(`Origen(es) web permitidos: ${origins.join(', ')}`);
  console.log(`Almacenamiento de suscripciones: ${databaseReady ? 'Supabase' : 'memoria temporal'}`);
});
