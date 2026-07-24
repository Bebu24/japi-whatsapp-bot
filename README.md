# Japi WhatsApp Bot — Piloto (v0.2)

Bot de pedidos por WhatsApp: menú → catálogo → carrito → total → cierre
(link de pago Stripe en modo test, o "pedido recibido" estilo funnel).

> ✅ **v0.2: catálogo REAL de Japi** (derivado de `src/lib/products.ts` del sitio).
> Sin precios (todo es "a cotizar", igual que el sitio): el bot arma el pedido
> con cantidades y personalización, y Japi cotiza por el chat.
> Las 3 tarjetas de obleas personalizadas del sitio son 1 fila aquí (misma oferta) → 10 filas, el máximo de WhatsApp.

---

## Cómo funciona (30 segundos)

1. El cliente le escribe al número de prueba de Meta.
2. Meta manda ese mensaje a nuestro Worker (`POST /webhook`).
3. El Worker lee en KV en qué paso iba la conversación, decide la respuesta
   y se la manda de vuelta a Meta, que la entrega al cliente.
4. Productos personalizables (obleas, canastas, cajas, latas, Día de Muertos):
   el bot pide el mensaje/nombre y la ocasión, y lo guarda en el pedido.
5. Al finalizar: "✅ Pedido recibido, Japi te confirma precio y entrega por este chat".

---

## Instalación (una sola vez)

### 1. Repo local
1. Extraer este zip en una carpeta nueva, p. ej. `japi-whatsapp-bot/`.
2. Terminal integrada de VS Code:
   - `git init` → `git add .` → `git commit -m "v0.1 esqueleto del bot"`
   - Crear repo vacío en GitHub y hacer push (igual que con los sitios).
3. `npm install` (solo instala herramientas de desarrollo; el Worker no usa dependencias en producción).

### 2. Crear el KV (la memoria del bot)
Dashboard de Cloudflare → **Storage & Databases → KV → Create namespace**.
- Nombre sugerido: `japi-bot-sessions`
- Copiar el **ID** que aparece y pegarlo en `wrangler.jsonc` donde dice
  `PEGAR_AQUI_EL_ID_DEL_KV`. Commit y push de ese cambio.

### 3. Crear el Worker conectado al repo
Dashboard → **Workers & Pages → Create → Workers → Import a repository**
→ elegir el repo `japi-whatsapp-bot`.
- Cloudflare detecta `wrangler.jsonc` y hace deploy con cada push (mismo flujo
  que los sitios: push = deploy).
- Al terminar tendrás una URL tipo `https://japi-whatsapp-bot.<tu-cuenta>.workers.dev`.

### 4. Variables y secretos
Worker → **Settings → Variables and Secrets**:

| Nombre | Tipo | Valor |
|---|---|---|
| `PHONE_NUMBER_ID` | Text | El "Identificador del número de teléfono" del panel de Meta |
| `ORDER_MODE` | Text | `whatsapp` o `stripe` (ver abajo) |
| `WHATSAPP_TOKEN` | **Secret** | El token de acceso del panel de Meta (el temporal de 24 h para empezar) |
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
- El token temporal de Meta **caduca a las 24 h**: si el bot deja de responder
  mañana, es eso — se genera otro en el panel y se actualiza el secreto.
  (El token permanente lo configuramos en el siguiente paso del piloto.)

## Qué sigue (v0.3, cuando el piloto convenza)

- Token permanente (usuario de sistema en Business Manager, por dashboard).
- Avisar a Japi de cada pedido nuevo (mensaje al número del dueño con plantilla).
- Webhook de Stripe para clientes con precios fijos.
