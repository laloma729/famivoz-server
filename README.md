# JICAMAVI Server

Servidor de señalización PeerJS y notificaciones push para **JICAMAVI – La Familia Siempre Cerca**.

## Despliegue en Render

1. En Render, conecta el repositorio `laloma729/famivoz-server`.
2. Runtime: **Node**. Build Command: `npm install`. Start Command: `npm start`.
3. Configura estas variables en **Environment**:

| Variable | Valor |
|---|---|
| `CORS_ORIGIN` | `https://laloma729.github.io` |
| `SUPABASE_URL` | URL del proyecto Supabase de JICAMAVI |
| `SUPABASE_SECRET_KEY` | Clave **secret** de Supabase (solo en Render; nunca en GitHub ni en la web) |
| `VAPID_PUBLIC_KEY` | Clave pública VAPID |
| `VAPID_PRIVATE_KEY` | Clave privada VAPID |
| `VAPID_SUBJECT` | `mailto:tu-correo@example.com` |

El servicio de Render de producción se llama `jicamavi-server` y su URL es:

`https://jicamavi-server.onrender.com`

La web debe utilizar esa URL como servidor de señalización y notificaciones.

### Claves VAPID

La clave pública de este proyecto está configurada en `config.js` del repositorio web. La clave privada correspondiente se configura únicamente en la variable `VAPID_PRIVATE_KEY` de Render.

Si alguna vez necesitas rotarlas, genera una pareja nueva con:

```bash
npx web-push generate-vapid-keys
```

Actualiza la clave pública en `famivoz/config.js` y la privada en Render. Nunca publiques la clave privada en GitHub ni en la aplicación.

## Almacenamiento persistente

El proyecto Supabase de JICAMAVI incluye la tabla `public.push_subscriptions`. El servidor la utiliza cuando tiene configuradas `SUPABASE_URL` y `SUPABASE_SECRET_KEY`. Así, las suscripciones push no se pierden al reiniciar Render.

Si esas variables no están configuradas, el servidor usa memoria temporal y las suscripciones se perderán al reiniciar.

## Rutas

- `GET /`: estado del servidor JICAMAVI.
- `GET /ping`: comprobación para UptimeRobot.
- `GET /health`: salud, modo de almacenamiento y suscripciones.
- PeerJS: `/peerjs`.
- `POST /subscribe`: registra o actualiza una suscripción para un código de seis caracteres.
- `POST /notify`: envía una notificación push al código indicado.

## Conexión de la web

PeerJS debe conectarse a `https://jicamavi-server.onrender.com` con `path: '/peerjs'` y `secure: true`. La clave pública VAPID se utiliza en la web; la privada permanece exclusivamente en Render.

## Limitaciones

- El servidor gestiona señalización PeerJS y notificaciones. Audio, vídeo, fotos y mensajes entre móviles siguen utilizando conexiones directas WebRTC/PeerJS y los servicios configurados por la aplicación.
- Para redes Wi-Fi restrictivas puede hacer falta un TURN externo. Un servidor STUN/TURN público no garantiza conexión en todas las redes.
- CORS reduce el acceso desde otros sitios web, pero no sustituye autenticación. Las rutas públicas tienen límites básicos por IP.
- El plan gratuito de Render puede suspender el servicio por inactividad. `/ping` permite comprobarlo, pero no garantiza que Render mantenga despierto un servicio gratuito.
