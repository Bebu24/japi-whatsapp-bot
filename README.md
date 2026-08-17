# Bot de pedidos por WhatsApp — Demo vendible (v1.6)

Bot de pedidos por WhatsApp: menú → catálogo → carrito → total → cierre
(link de pago Stripe en modo test, o "pedido recibido" estilo funnel).

> **Qué es esto:** un producto terminado y funcional, listo para vender y
> adaptar. Usa el catálogo real de Japi como **contenido de muestra** —
> Japi NO está detrás de esta demo y no recibe nada de ella.
>
> ⚠️ **Los precios son de demostración**, inventados y redondeados. El sitio
> de Japi no publica precios. El bot los anuncia como tales en el chat.
>
> **Para adaptarlo a un cliente nuevo son DOS archivos:**
> `src/site.ts` (marca, color, horario, datos de transferencia y **todos los
> textos** de la conversación) y `src/catalog.ts` (productos, precios, fotos).
> Más las variables de `wrangler.jsonc` y las fotos en `public/products/`.
> `src/flow.ts` ya no contiene ningún texto: es solo lógica.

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

## Formulario nativo (WhatsApp Flows)

Con un Flow, el cliente elige **producto, cantidad y personalización en una
sola pantalla** dentro de WhatsApp, en vez de tres mensajes seguidos.

**El catálogo NO se escribe dentro del Flow.** Viaja en el mensaje
(`flow_action_payload`), así que `src/catalog.ts` sigue siendo la única
fuente de verdad: agregar un producto es editar una línea, como siempre.

**Crear el Flow (una vez por cliente):**

1. Panel de Meta → **WhatsApp Manager → Cuenta → Flujos (Flows)** →
   **Crear flujo** → nombre `pedido` → categoría **Otro** → crear desde cero.
2. En el editor, cambiar a la vista de **JSON** y pegar el contenido de
   `flow.json` (está en la raíz de este repo).
3. **Guardar.** Si el editor se queja de la versión (`"version": "5.1"`),
   cambiarla por la que ofrezca el propio editor: Meta va publicando
   versiones nuevas y el validador indica cuál acepta.
4. Usar **Vista previa** para ver el formulario. Los datos de ejemplo que se
   muestran vienen de los bloques `__example__` del JSON; en producción los
   sustituye el catálogo real.
5. Copiar el **ID del flujo** y ponerlo en `FLOW_ID` en `wrangler.jsonc`.

**Probar antes de publicar:** con `"FLOW_MODE": "draft"` se puede enviar el
Flow sin publicarlo, solo para pruebas. Al terminar, publicar el Flow en el
panel y cambiar a `"FLOW_MODE": "published"`.

> Un Flow publicado **ya no se puede modificar**: cambios mayores requieren
> crear otro. Por eso conviene dejarlo bien en modo borrador.

> Si `FLOW_ID` está vacío, o si el envío del Flow falla, el bot cae
> automáticamente a la lista interactiva. Todo funciona igual, solo con más
> mensajes.

> ⚠️ **Flows exige verificación de negocio en Meta.** Sin ella, el envío
> falla con `139000 Blocked by Integrity`. No es un error del código: es un
> requisito de la plataforma. También hay que saber que **los Flows no se
> ven en WhatsApp Web ni Desktop**, solo en la app del teléfono.

**Limitación conocida:** el campo de personalización aparece siempre, para
todos los productos. Si el cliente lo llena en un producto que no la admite,
el bot lo avisa en el chat en vez de ignorarlo. Ocultarlo según el producto
requeriría un Flow con endpoint cifrado (RSA), bastante más complejo.

## Variantes (sabor, color…)

Un producto puede pedir que el cliente elija una variante antes de la
cantidad. Se declara en `src/catalog.ts`:

```ts
variantes: {
  etiqueta: "Sabor",
  opciones: ["Sal y limón", "Nopal", "Quesito", "Chipotle", "Habanero"],
},
```

Cada unidad es de una sola variante: 2 bolsas de chipotle y 1 de nopal son
**dos líneas** del pedido. Dos elecciones iguales se suman.

*(Las usan churritos —5 sabores— y gomitas —7 sabores—.)*

## Personalización por producto

Por defecto el bot pide mensaje **y** ocasión. Un producto puede tener su
propia pregunta con `promptPersonalizacion` — por ejemplo, las obleas de Día
de Muertos solo piden el nombre.

## Fotos de producto

Van en `public/products/` y se sirven desde el propio Worker
(`PUBLIC_BASE_URL/products/archivo.jpg`). Cada producto las referencia con el
campo `imagen` en `src/catalog.ts`; al elegirlo, la foto encabeza el mensaje
de cantidad.

> ⚠️ **WhatsApp NO acepta WebP** en mensajes de imagen: solo JPEG y PNG. Las
> fotos del sitio de Japi (WebP) se convirtieron a JPEG, redimensionadas a
> 1000 px y calidad 82.

Un producto sin `imagen` se muestra sin foto, sin romper nada.

> ⚠️ La foto de "Lata de regalo" está prestada de la lata navideña del sitio,
> recortada para quitar la tapa. Aun así se ven motivos de Navidad. Sustituir
> por una foto propia antes de vender.

## Datos de entrega

Antes de cobrar, el bot pregunta *A domicilio* o *Recojo yo*. Si elige
domicilio, pide la ubicación con el botón nativo de WhatsApp (el cliente
manda su pin); también acepta la dirección escrita a mano.

La ubicación aparece como enlace a Google Maps en el aviso al negocio y en
el panel. Se desactiva con `pedirEntrega: false` en `src/site.ts`.

## Las dos versiones del bot: `AI_ENABLED`

Un solo interruptor en `wrangler.jsonc`:

| Valor | Comportamiento |
|---|---|
| `"false"` | **Versión clásica.** Solo botones y listas. Texto libre → "no entendí". |
| `"true"` | **Versión con IA.** Entiende mensajes escritos: *"quiero 3 bolsas de gomitas de toronja y 5 obleas que digan Feliz Cumple Ana"* arma el pedido completo. |

Cambiarlo es editar una línea y hacer push. No hay dos bots ni dos repos.

### Cómo funciona (y por qué es seguro)

**El modelo NUNCA le escribe al cliente.** Su único trabajo es traducir el
mensaje a datos estructurados. Todo lo que el cliente lee lo genera el código
de siempre, con los precios de `catalog.ts` y los textos de `site.ts`.

Toda salida del modelo se valida contra el catálogo real antes de usarse:

- Producto que no existe → se descarta
- Sabor que no existe para ese producto → se ignora y el bot lo pregunta por chat
- Cantidad absurda o negativa → se normaliza a 1
- Personalización en un producto que no la admite → se ignora
- JSON inválido o texto conversacional → se descarta y sigue el flujo normal

**Por qué importa:** en 2024 un tribunal condenó a Air Canada por una promesa
que inventó su chatbot. Como aquí el modelo no redacta, no puede inventar un
precio ni prometer una entrega.

Las **preguntas** ("¿hacen envíos a Silao?") no se responden con IA: se
derivan a *Hablar con el negocio*. El bot nunca improvisa información.

### Dónde se intenta

En los pasos **MENU, BROWSING y CART** — donde el cliente razonablemente
escribiría un pedido. **Nunca** en el paso de personalización (ahí el texto
*es* el mensaje de la oblea) ni en atención humana. Los botones y las filas
de lista jamás pasan por la IA.

### Datos incompletos

Si el mensaje trae artículos a los que les falta un dato (el sabor, el
mensaje de la oblea), el bot **agrega lo que sí está completo y pregunta de
inmediato lo que falta**. No descarta nada en silencio.

*"3 bolsas de gomitas de toronja y 4 bolsas más"* → agrega las 3 de toronja
y pregunta de qué sabor son las otras 4.

### Qué modelo usar (medido, no supuesto)

Comparación real con `/ai-test`, sobre el mensaje
*"quiero 3 bolsas de gomitas de toronja y 5 obleas que digan Feliz Cumple Ana"*:

| Modelo | Tiempo | Resultado |
|---|---|---|
| **`@cf/meta/llama-3.3-70b-instruct-fp8-fast`** | **1.3 s** | ✅ correcto — **el elegido** |
| `@cf/mistral/mistral-7b-instruct-v0.1` | 4.9 s | ❌ puso la personalización en `variante` |
| `@cf/google/gemma-4-26b-a4b-it` | 7.1 s | ✅ correcto, pero 5× más lento |
| `@cf/zai-org/glm-4.7-flash` | 10.5 s | ❌ inventó el id `oblas-personalizadas` |

**Los modelos de razonamiento son malos para esto:** piensan antes de
escribir y aquí no hay nada que razonar, solo extraer datos.

Nota: en dos de los cuatro modelos el validador evitó que entrara basura al
pedido. No es opcional.

### Notas sobre los modelos

- **Pídeles JSON en una sola línea.** Sin esa instrucción devuelven el JSON
  con formato bonito, gastan cientos de tokens en espacios, tardan segundos
  de más y pueden truncarse a media palabra (y ahí se pierde todo).
- `max_tokens` va en 2000: los modelos de razonamiento gastan tokens
  "pensando" antes de escribir.
- **No todos los modelos están en el plan gratuito.** El error lo dice
  explícitamente (`Model ... is not available on the Workers Free plan`).

### El modelo se puede cambiar

Cloudflare depreca modelos cada tanto. Por eso el modelo vive en la variable
`AI_MODEL` de `wrangler.jsonc`: si el actual deja de existir, se cambia ahí
sin tocar código. Vacío = el predeterminado de `src/ai.ts`.

**Para probar un modelo desde el navegador**, sin desplegar cada intento,
el propio Worker tiene un probador (pide usuario y contraseña del panel):

- `TU-WORKER.workers.dev/ai-test` → el modelo configurado, con un pedido de ejemplo
- `...?model=@cf/uno/a,@cf/otro/b,@cf/tres/c` → compara varios en paralelo y
  los ordena: los que funcionan primero, el más rápido arriba
- `...&msg=quiero 2 churritos de nopal` → prueba otro mensaje

**Ejecuta la extracción real**, no un "di hola": responde qué entendió el
modelo (`interpretacion`, ya validado contra el catálogo) y qué devolvió tal
cual (`crudo`, por si hay que depurar el formato). `ok: true` significa que
sacó al menos un artículo válido.

> **Los modelos no responden todos igual:** unos devuelven `{response:"..."}`
> y otros el formato de OpenAI `{choices:[{message:{content:"..."}}]}`. Los de
> razonamiento además gastan tokens "pensando" antes de escribir. El código
> maneja los tres casos y pide 800 tokens para que quepa el razonamiento.

También está el Playground de Cloudflare: dashboard → **AI → Workers AI**.
Ojo: *AI* vive en el nivel de **cuenta**, no dentro de un dominio — si estás
viendo un sitio, sal de él primero (clic en el logo de Cloudflare).

### Diagnóstico

Cada intento deja rastro en Observability → Events:

- `[ai] no se usa — AI_ENABLED="false" binding=true` → está apagada
- `[ai] no se usa — AI_ENABLED="true" binding=false` → falta el bloque `ai`
  en `wrangler.jsonc`
- `[ai] "quiero 3 gomitas…" → 1 artículos, pregunta=false` → funcionó
- `[ai] falló el modelo "..." → Error: ...` → el modelo no existe, fue
  deprecado o se acabó la cuota. El mensaje lo dice; probar otro en `AI_MODEL`.

### Costo

Workers AI corre en la misma cuenta de Cloudflare: **10,000 neuronas gratis
al día** (~200 interpretaciones), y después alrededor de **$0.55 USD por cada
mil mensajes interpretados**. Solo se llama cuando el cliente escribe texto
libre que no es un botón — un pedido hecho con botones no gasta nada.

> Meta prohíbe desde enero de 2026 los asistentes de IA de propósito general
> en WhatsApp. Un bot de pedidos que usa IA por dentro está permitido; un
> "pregúntame lo que sea" no. Por eso las preguntas se derivan a un humano.

## Mensajes que el bot no procesa

**Audio, imagen, sticker, video, documento, contacto y reacción** reciben una
respuesta específica ("no puedo escuchar audios, escríbeme o usa los botones")
en vez de repetir el menú en silencio. Si el cliente estaba a media captura de
personalización, el bot le repite qué falta para que no quede colgado.

Los **emojis son texto** y se procesan normal.

**Botones de mensajes viejos:** el chat conserva los botones de pedidos ya
cerrados y siguen siendo tocables. El bot los reconoce y responde "ese botón
es de un pedido anterior", en vez de mandar la bienvenida sin explicación.

## Mensajes duplicados

Meta reintenta la entrega de un webhook hasta por 7 días si no recibe un
200, y los reintentos llegan a todas las apps suscritas — pueden llegar
duplicados. El bot guarda los últimos 30 `message.id` por conversación y
descarta los repetidos. **Sin esto, un "Finalizar pedido" reintentado
generaría dos pedidos y dos cobros.**

## Duración de la sesión y pedido abandonado

El pedido de cada cliente vive **24 horas** desde su último mensaje. Cada
mensaje reinicia el reloj.

Si deja artículos sin finalizar, a las **3 horas** de inactividad el bot le
escribe un recordatorio ("tu pedido sigue guardado"). Si no vuelve, a las 24 h
se borra todo. Se configura en `src/site.ts` → `horasRecordatorio`.

> **Por qué 3 y no 23:** Meta solo permite escribirle a un cliente dentro de
> las 24 h posteriores a *su* último mensaje. Un aviso "tu sesión expiró"
> enviado al expirar llegaría cuando ya no se puede enviar. Por eso el
> recordatorio va antes, no después.

Además, cuando el cliente vuelve al catálogo con un pedido en curso, el
encabezado se lo recuerda ("Tu pedido sigue guardado (2 artículos)") — antes
parecía que se había perdido.

## Horario de atención

Se define en `src/site.ts` → `horario` (0 = domingo … 6 = sábado; un día
ausente = cerrado) y `zonaHoraria`.

Fuera de horario el bot **avisa pero sigue tomando el pedido**: dice cuándo
abren y deja completar la compra.

> El cálculo usa `Intl.DateTimeFormat` con la zona del negocio, no la hora
> del servidor: los Workers corren en UTC y usar su hora daría el resultado
> equivocado. El horario de verano se maneja solo.

## Métodos de pago

El bot elige según lo que esté configurado:

| Configurado | Qué hace al finalizar |
|---|---|
| Stripe **y** transferencia | Pregunta al cliente: *Tarjeta* o *Transferencia* |
| Solo Stripe | Botón de pago directo |
| Solo transferencia | Manda banco, CLABE, titular, monto y folio como concepto |
| Ninguno / sin precios | "El negocio te confirma" (cotización) |

Los datos bancarios van en `src/site.ts` → `transferencia`. Si `clabe` está
vacío, esa opción no se ofrece.

**Transferencia, CoDi o efectivo se confirman a mano desde el panel** (ver
abajo): el dueño ve el depósito, toca *Marcar pagado*, y el cliente recibe
la confirmación en su chat. Eso permite vender a negocios que no quieren
pagar comisión, sin integrar nada más.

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
Pagado*.

Cada pedido no pagado tiene un botón **Marcar pagado**: pide confirmación,
cambia el estado y le avisa al cliente por WhatsApp. Es la vía para
transferencia, CoDi y efectivo. Con Stripe el estado cambia solo, por webhook.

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

## Qué falta

**Para vender a un cliente real** (no es código, es trámite):
- Número propio del cliente + verificación de negocio en Meta (1–3 días).
- Token permanente, app en Live y suscrita al WABA, plantilla aprobada.
- **Decidir el modelo del número**: dedicado (ya soportado) o coexistencia
  (requiere ser Meta Tech Provider).

**Mejoras pendientes:**
- **Alerta de caída**: si el token expira, nadie se entera hasta que un
  cliente se queja.

## Historial

- **v1.6** — Modelo fijado a `llama-3.3-70b-instruct-fp8-fast` tras comparar
  cuatro candidatos: 1.3 s contra los 7-10 s de los demás.
- **v1.5.5** — Los datos faltantes se preguntan de inmediato aunque el
  carrito ya tenga artículos; se pide JSON compacto al modelo.
- **v1.5.4** — Soporte para los distintos formatos de respuesta de los
  modelos; `/ai-test` ahora ejecuta la extracción real.
- **v1.5.3** — Probador de modelos en `/ai-test` para verificar cuál funciona
  sin desplegar cada intento.
- **v1.5.2** — Modelo de IA configurable (`AI_MODEL`); el error real del
  modelo ahora sí aparece en los logs.
- **v1.5.1** — La IA se intenta en todos los pasos donde aplica (antes solo
  desde el menú); logs de diagnóstico.
- **v1.5** — Versión con IA activable por `AI_ENABLED`: interpreta pedidos
  escritos en lenguaje natural. El modelo solo extrae datos, nunca redacta.
- **v1.4.1** — Respuesta específica a audios/imágenes/stickers; los botones de
  pedidos ya cerrados se reconocen como expirados.
- **v1.4** — Datos de entrega con ubicación nativa; indicador "escribiendo…";
  descarte de webhooks duplicados.
- **v1.3.1** — Lista completa de sabores de gomitas (7).
- **v1.3** — Sabores en gomitas; recordatorio de pedido abandonado a las 3 h;
  el catálogo avisa que el pedido sigue guardado.
- **v1.2** — Variantes de sabor; personalización por producto; opción de
  quitar artículos del pedido.
- **v1.1** — Respaldo automático a lista si el Flow falla; los botones del
  menú funcionan también desde el catálogo (ya no hay callejón sin salida).
- **v1.0** — Formulario nativo con WhatsApp Flows: producto, cantidad y
  personalización en una sola pantalla, con el catálogo alimentado desde el
  código. Respaldo automático a lista interactiva si no hay `FLOW_ID`.
- **v0.9** — Fotos de producto; horario de atención; pago por transferencia
  y confirmación manual desde el panel; todos los textos movidos a
  `src/site.ts`; eliminado el log del teléfono del cliente.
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
