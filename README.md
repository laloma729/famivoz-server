# FamiVoz Server

Servidor propio para la aplicación familiar FamiVoz: señalización PeerJS, comprobación de estado y notificaciones Web Push.

## Despliegue gratuito en Render

1. En Render, crea un **New Web Service** y conecta el repositorio `laloma729/famivoz-server`.
2. Runtime: **Node**. Build Command: `npm install`. Start Command: `npm start`.
3. Añade estas variables en **Environment**:
   - `CORS_ORIGIN` = `https://laloma729.github.io` (origen de GitHub Pages; si el repositorio web tiene otro dominio, cámbialo por ese origen).
   - `VAPID_PUBLIC_KEY` = clave pública VAPID.
   - `VAPID_PRIVATE_KEY` = clave privada VAPID.
   - `VAPID_SUBJECT` = `mailto:tu-correo@example.com` (pon tu correo).
4. Render asignará una URL HTTPS, por ejemplo `https://famivoz-server.onrender.com`. Guarda la URL real para configurar la web.

### Generar claves VAPID

En un ordenador con Node.js, ejecuta:

```bash
npx web-push generate-vapid-keys
```

Copia la clave **Public Key** a `VAPID_PUBLIC_KEY` y la **Private Key** a `VAPID_PRIVATE_KEY` en Render. No publiques la clave privada ni la pongas en el código de la web.

## Rutas

- `GET /` estado básico.
- `GET /ping` comprobación para UptimeRobot.
- `GET /health` estado y número de suscripciones en memoria.
- PeerJS: `/peerjs` (la web debe usar `host` de Render, `path: '/peerjs'`, `secure: true`).
- `POST /subscribe` JSON: `{ "code": "ABC234", "subscription": { ...PushSubscription... } }`.
- `POST /notify` JSON: `{ "code": "ABC234", "title": "FamiVoz", "body": "Te están llamando", "url": "/" }`.

## Limitaciones importantes

- Las suscripciones push se guardan en memoria. En Render gratuito se pueden perder al reiniciar o desplegar el servicio. Para conservarlas de forma permanente habrá que conectar una base de datos gratuita (por ejemplo Supabase) o almacenamiento persistente.
- El servidor solo ofrece el canal de señalización. El audio, vídeo y mensajes siguen circulando entre móviles mediante WebRTC; para redes restrictivas puede hacer falta un TURN externo.
- CORS limita los orígenes de navegador, pero no sustituye autenticación. No envíes datos privados ni permitas que terceros abusen de la ruta de notificaciones.
- Las rutas push quedan operativas cuando se configuran las claves VAPID y la web incorpora el registro del Service Worker, la suscripción y las llamadas a `/notify`. El código web actual todavía debe actualizarse para usar este servidor.
