# Bot de pedidos por WhatsApp — Demo vendible (v0.8)

Bot de pedidos por WhatsApp: menú → catálogo → carrito → total → cierre
(link de pago Stripe en modo test, o "pedido recibido" estilo funnel).

> **Qué es esto:** un producto terminado y funcional, listo para vender y
> adaptar. Usa el catálogo real de Japi como **contenido de muestra** —
> Japi NO está detrás de esta demo y no recibe nada de ella.
>
> ⚠️ **Los precios son de demostración**, inventados y redondeados. El sitio
> de Japi no publica precios. El bot los anuncia como tales en el chat.
>
> **Para adaptarlo a un cliente nuevo:** `src/site.ts` (marca y color),
> `src/catalog.ts` (productos y precios), los textos de bienvenida y cierre
> en `src/flow.ts`, y las variables de `wrangler.jsonc`.

---

## Cómo funciona (30 segundos)

1. El cliente le escribe al número de prueba de Meta.
2. Meta manda ese mensaje a nuestro Worker (`POST /webhook`).
3. El Worker le pregunta al Durable Object de ese cliente en qué paso iba,
   decide la respuesta y se la manda a Meta, que la entrega al cliente.
4. Productos personalizables (obleas, canastas, cajas, latas, Día de Muertos):
   el bot pide el mensaje/nombre y la ocasión, y lo guarda en el pedido.
5. Al finalizar: "✅ Pedido recibido, Japi te confirma precio y entrega por este chat".

---

## Aviso de pedidos al negocio

Cuando un cliente cierra su pedido, el bot le avisa por WhatsApp al número
de `BUSINESS_WHATSAPP`. **En la demo ese debe ser tu número, nunca el del
negocio real.** Si se deja vacío, no se avisa a nadie.

Hay dos modos:

**a) Texto libre (para probar hoy).** Deja `NOTIFY_TEMPLATE_NAME` vacío.
Limitación de Meta: solo llega si ese número le escribió al bot en las
últimas 24 h. Sirve para probar, no para producción.

**b) Plantilla aprobada (producción).** Meta solo permite escribir fuera de
la ventana de 24 h con una plantilla aprobada. Se crea en WhatsApp Manager →
Plantillas de mensajes → Crear:

- Nombre: `nuevo_pedido` · Categoría: **Utilidad** · Idioma: **Español (MX)**
- Cuerpo (pegar tal cual, con las variables):

  `🔔 Nuevo pedido de {{1}}. Artículos: {{2}}. Total: {{3}}. Responde a este chat para confirmar.`

Al aprobarse, poner `"NOTIFY_TEMPLATE_NAME": "nuevo_pedido"` en `wrangler.jsonc`.

> Los parámetros de plantilla no admiten saltos de línea — por eso el aviso
> por plantilla va en una sola línea separada por " · ", y el de texto libre
> va en varias líneas. El código maneja ambos.

## Cobro (Stripe en modo prueba)

Con `"ORDER_MODE": "stripe"`, el pedido cierra con un link de pago por el
monto exacto. Hace falta el secreto `STRIPE_SECRET_KEY` con una clave
**`sk_test_...`** (modo prueba: tarjeta `4242 4242 4242 4242`, cualquier
fecha futura y CVC; no mueve dinero real).

Con `"ORDER_MODE": "whatsapp"` cierra con "el negocio te confirma", sin cobro.
Se cambia sin tocar código: es el modo para clientes que cotizan.

El pago llega como un **botón** ("Pagar ahora"), no como un enlace crudo:
Meta mapea la URL al botón y el cliente nunca ve la dirección larga de Stripe.

> La ventana interna de WhatsApp solo existe en la app del **teléfono**. En
> WhatsApp Desktop el enlace se abre en el navegador del sistema — no es un
> fallo. El cobro nativo dentro del chat no existe en México todavía.

Después de pagar, el cliente vuelve a `/gracias`, una página que sirve el
propio Worker (`src/pages.ts`). Se configura con `PUBLIC_BASE_URL` en
`wrangler.jsonc`. Al adaptar el sistema a un cliente, ahí se cambian el
nombre y el color, o se apunta a una página de su sitio.

## Registro de pedidos y panel (D1)

Cada pedido recibe un **folio** (`JP-4K7M2X`) que aparece en el chat del
cliente, en el aviso al negocio y en el panel. Los pedidos se guardan en
**D1**, la base SQL de Cloudflare (plan gratuito).

**Configurar:**
1. Dashboard → **Storage & Databases → D1 → Create database**
   (nombre: `japi-bot-pedidos`).
2. Copiar el **Database ID**.
3. En `wrangler.jsonc`, descomentar el bloque `d1_databases` y pegar el ID.
4. Commit y push. **La tabla se crea sola** en el primer pedido; no hay que
   correr SQL a mano.

> D1 es **opcional**: si no se configura, el bot funciona igual y solo avisa
> en los logs que no está guardando. Por eso el bloque viene comentado —
> así el deploy nunca se rompe por un ID faltante.

**El panel** vive en `/pedidos` y está protegido con usuario y contraseña
del navegador. Crear dos secretos en el Worker: `ADMIN_USER` y
`ADMIN_PASSWORD`. Sin ambos, la ruta se apaga y no sirve ningún dato.

Muestra folio, fecha, cliente (con enlace directo a su chat), artículos con
su personalización, total y estado: *Por cotizar · Pendiente de pago ·
Pagado*. El estado pasa a Pagado solo cuando Stripe confirma.

## El número del bot y la atención humana

Un número registrado en la Cloud API **deja de funcionar en la app de
WhatsApp del teléfono**. Eso obliga a elegir antes de vender:

**a) Número dedicado al bot** (lo que se puede vender hoy). El negocio
conserva su número de siempre en la app; el bot vive en uno nuevo.
Poner el número humano en `HUMAN_WHATSAPP`: "Hablar con el negocio"
muestra un botón que abre el chat con la persona, con mensaje ya escrito.

**b) Coexistencia** (app + API en el mismo número, sincronizados). Es la
solución buena, disponible en México. **Requiere ser Meta Tech Provider**:
negocio verificado ante Meta, revisión de app aprobada, y construir el flujo
de Embedded Signup. Con coexistencia se deja `HUMAN_WHATSAPP` vacío: el bot
se calla y el dueño contesta desde su app, en el mismo chat.

El código soporta ambos sin cambios: es una variable.

## Confirmación de pago (webhook de Stripe)

Cuando el cliente paga, Stripe le avisa al Worker y el bot manda la
confirmación al chat + un segundo aviso al negocio ("Pedido PAGADO").

**Configurar (una vez):**

1. Stripe (con **modo prueba** activado) → Developers → **Webhooks** →
   *Add endpoint*.
2. URL: `https://TU-WORKER.workers.dev/stripe-webhook`
3. Evento a escuchar: **`checkout.session.completed`** (solo ese).
4. Al crearlo, Stripe muestra el **Signing secret** (`whsec_...`). Cópialo.
5. Cloudflare → Worker → Settings → Variables and Secrets → **Add** →
   nombre `STRIPE_WEBHOOK_SECRET`, tipo **Secret**, pegar el `whsec_...`.
6. Deploy.

> **Por qué la firma importa:** esa URL es pública; cualquiera podría mandarle
> un POST fingiendo un pago para que el bot confirme un pedido que nadie pagó.
> El Worker verifica la firma HMAC de Stripe y descarta lo que no cuadre —
> incluidos eventos legítimos pero viejos (ataques de repetición).

Para probar: haz un pedido, paga con `4242 4242 4242 4242`, y vuelve a
WhatsApp. Debe estar esperándote la confirmación. En Stripe → Webhooks →
tu endpoint se ve el historial de entregas y la respuesta del Worker.

## Instalación (una sola vez)

### 1. Repo local
1. Extraer este zip en una carpeta nueva, p. ej. `japi-whatsapp-bot/`.
2. Terminal integrada de VS Code:
   - `git init` → `git add .` → `git commit -m "v0.1 esqueleto del bot"`
   - Crear repo vacío en GitHub y hacer push (igual que con los sitios).
3. `npm install` (solo instala herramientas de desarrollo; el Worker no usa dependencias en producción).

### 2. La memoria del bot: nada que crear
Desde v0.3 el estado vive en un **Durable Object** (`Conversation`), que se
crea solo en el primer deploy gracias a la migración declarada en
`wrangler.jsonc`. No hay que dar de alta nada en el dashboard.

> El KV de la v0.2 ya no se usa. Se puede borrar el namespace
> `japi-bot-sessions` desde Storage & Databases → KV cuando quieras.

### 3. Crear el Worker conectado al repo
Dashboard → **Workers & Pages → Create → Workers → Import a repository**
→ elegir el repo `japi-whatsapp-bot`.
- Cloudflare detecta `wrangler.jsonc` y hace deploy con cada push (mismo flujo
  que los sitios: push = deploy).
- Al terminar tendrás una URL tipo `https://japi-whatsapp-bot.<tu-cuenta>.workers.dev`.

### 4. Variables y secretos
`PHONE_NUMBER_ID` y `ORDER_MODE` ya viven en `wrangler.jsonc`. Solo los
secretos se ponen en el dashboard → Worker → **Settings → Variables and Secrets**:

| Nombre | Tipo | Valor |
|---|---|---|
| `WHATSAPP_TOKEN` | **Secret** | Token permanente del usuario del sistema (Business Manager) |
| `STRIPE_SECRET_KEY` | **Secret** | Clave `sk_test_...` de Stripe (solo si `ORDER_MODE=stripe`) |
| `STRIPE_WEBHOOK_SECRET` | **Secret** | Signing secret `whsec_...` del webhook de Stripe |
| `ADMIN_USER` | **Secret** | Usuario del panel `/pedidos` |
| `ADMIN_PASSWORD` | **Secret** | Contraseña del panel `/pedidos` |
| `VERIFY_TOKEN` | **Secret** | Una palabra que TÚ inventas, p. ej. `japi-piloto-2026` |
| `STRIPE_SECRET_KEY` | **Secret** | Solo si `ORDER_MODE=stripe`. Usar la clave **sk_test_...** |

Después de guardar, re-desplegar (botón Deploy o un push vacío).

**ORDER_MODE:** para Japi usar `whatsapp`. El modo `stripe` queda construido
pero inactivo: solo cobra artículos con precio, y en Japi todos son "a cotizar".
Sirve tal cual para un futuro cliente con precios fijos.

### 5. Conectar el webhook en Meta
Panel de Meta → tu app → WhatsApp → **Configuración** (Configuration):
1. En **Webhook**, clic en Editar:
   - **Callback URL:** `https://japi-whatsapp-bot.<tu-cuenta>.workers.dev/webhook`
   - **Verify token:** exactamente la misma palabra que pusiste en `VERIFY_TOKEN`
   - Guardar. Si todo está bien, Meta acepta (esa es la verificación GET).
2. En **Webhook fields**, suscribirse al campo **`messages`** (botón Manage/Suscribir).

### 6. Probar
Desde tu WhatsApp personal (número ya registrado como destinatario de prueba),
escribe **hola** al número de prueba. Debe responder el menú con botones.

---

## Depuración

- Worker → **Logs** (Live) en el dashboard: ahí salen los `console.error`
  (errores de la API de WhatsApp o de Stripe).
- Si Meta rechaza la URL del webhook: casi siempre el `VERIFY_TOKEN` no
  coincide o falta `/webhook` al final de la URL.
- Si el bot responde con error 401, el token caducó o se pegó mal. El token
  permanente (usuario del sistema en Business Manager) no caduca.
- **La app de Meta debe estar en modo Live** y la app debe estar **suscrita al
  WABA** (`POST /{WABA_ID}/subscribed_apps` en el Explorador de la API Graph).
  Sin eso, el botón "Probar" del panel sí llega al webhook, pero los mensajes
  reales de los clientes no. Es el fallo más difícil de diagnosticar.
- México entrega los números como `521XXXXXXXXXX` pero la API a veces exige
  `52XXXXXXXXXX`. El bot reintenta solo con el formato alterno al recibir el
  error 131030.

## Qué falta para "terminado"

- **Datos de entrega**: dirección y fecha, después de pagar.
- **Quitar el log del teléfono** en `src/index.ts` antes de tocar un cliente real.
- **Mover los textos conversacionales** de `src/flow.ts` a `src/site.ts`.
- **Fotos de producto** en el catálogo.
- **Horarios de atención**: fuera de horario, avisar el tiempo de respuesta.
- **WhatsApp Flows**: elegir producto + cantidad + personalización en un solo
  formulario nativo, en vez de mensajes sucesivos.

## Historial

- **v0.8** — Registro de pedidos en D1 con folio; panel `/pedidos` protegido
  con autenticación básica; `src/site.ts` con la identidad del negocio.
- **v0.7** — Derivación a atención humana (`HUMAN_WHATSAPP`), compatible
  tanto con número dedicado como con coexistencia.
- **v0.6** — Webhook de Stripe con verificación de firma: confirmación de
  pago en el chat y aviso "Pedido PAGADO" al negocio. Circuito cerrado.
- **v0.5** — Pago como botón (`cta_url`) en vez de enlace crudo; páginas de
  retorno `/gracias` y `/cancelado` servidas por el propio Worker.
- **v0.4** — Precios de demostración; aviso de pedido al negocio
  (`BUSINESS_WHATSAPP`), por texto libre o por plantilla; cierre con cobro.
- **v0.3** — Estado en Durable Objects (KV causaba que el bot repitiera el
  menú); paso "HUMAN" para que el bot se calle tras "Hablar con Japi".
- **v0.2.1** — Reintento automático con el formato alterno del número mexicano.
- **v0.2** — Catálogo real de Japi, sin precios, con paso de personalización.
- **v0.1** — Esqueleto: webhook, menú, catálogo, carrito.
