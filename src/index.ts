// Punto de entrada del Worker.
// - GET  /webhook : Meta lo llama UNA vez al configurar, para verificar que
//                   el endpoint es tuyo (te manda un reto y hay que devolverlo).
// - POST /webhook : Meta lo llama cada vez que alguien le escribe al bot.

import { handleMessage, type Incoming } from "./flow";
import { construirSystem, llamarModelo, validar } from "./ai";
import { listarPedidos, marcarPagado, obtenerPedido } from "./db";
import { PAGINA_CANCELADO, PAGINA_GRACIAS, paginaPedidos } from "./pages";
import { confirmarPagoManual } from "./notify";
import { handleStripeWebhook } from "./stripe-webhook";
export { Conversation } from "./conversation";
import type { Env } from "./types";
import { markReadAndTyping } from "./whatsapp";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Páginas de retorno del checkout de Stripe.
    if (url.pathname === "/gracias") return html(PAGINA_GRACIAS);
    if (url.pathname === "/cancelado") return html(PAGINA_CANCELADO);

    // Probador de modelos de IA (protegido con las credenciales del panel).
    // Permite verificar qué modelo funciona sin desplegar cada intento:
    //   /ai-test                        → prueba el modelo configurado
    //   /ai-test?model=@cf/otro/modelo  → prueba uno específico
    if (url.pathname === "/ai-test") return probarModelo(request, env, url);

    // Panel de pedidos del negocio (protegido).
    if (url.pathname === "/pedidos") return panelPedidos(request, env);
    if (url.pathname === "/pedidos/confirmar") {
      return confirmarPedido(request, env, ctx);
    }

    // Webhook de Stripe (confirmación de pago).
    if (url.pathname === "/stripe-webhook") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", { status: 405 });
      }
      return handleStripeWebhook(request, env, ctx);
    }

    if (url.pathname !== "/webhook") {
      return new Response("japi-whatsapp-bot OK", { status: 200 });
    }

    if (request.method === "GET") return verifyWebhook(url, env);
    if (request.method === "POST") return receiveMessage(request, env, ctx);
    return new Response("Method not allowed", { status: 405 });
  },
} satisfies ExportedHandler<Env>;

/**
 * Panel de pedidos con autenticación básica del navegador.
 * Si no hay credenciales configuradas, la ruta se apaga: nunca se sirven
 * datos de clientes sin protección.
 */
async function panelPedidos(request: Request, env: Env): Promise<Response> {
  if (!env.ADMIN_USER || !env.ADMIN_PASSWORD) {
    return new Response("Panel no configurado (faltan ADMIN_USER/ADMIN_PASSWORD).", {
      status: 503,
    });
  }

  const cabecera = request.headers.get("authorization") ?? "";
  if (!credencialesValidas(cabecera, env.ADMIN_USER, env.ADMIN_PASSWORD)) {
    return new Response("Acceso restringido", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Pedidos", charset="UTF-8"' },
    });
  }

  try {
    const pedidos = await listarPedidos(env);
    return html(paginaPedidos(pedidos, Boolean(env.DB)));
  } catch (err) {
    console.error("error listando pedidos", err);
    return new Response("Error consultando pedidos", { status: 500 });
  }
}

/**
 * Confirmación manual de pago desde el panel (transferencia, CoDi, efectivo).
 * Avisa al cliente por WhatsApp y marca el pedido como pagado.
 */
async function confirmarPedido(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!env.ADMIN_USER || !env.ADMIN_PASSWORD) {
    return new Response("Panel no configurado", { status: 503 });
  }
  if (
    !credencialesValidas(
      request.headers.get("authorization") ?? "",
      env.ADMIN_USER,
      env.ADMIN_PASSWORD,
    )
  ) {
    return new Response("Acceso restringido", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Pedidos", charset="UTF-8"' },
    });
  }

  const formulario = await request.formData();
  const folio = String(formulario.get("folio") ?? "").trim();
  if (!folio) return new Response("Falta el folio", { status: 400 });

  const pedido = await obtenerPedido(env, folio);
  if (!pedido) return new Response("Pedido no encontrado", { status: 404 });

  // Si ya estaba pagado, no se vuelve a avisar al cliente.
  if (pedido.estado !== "pagado") {
    await marcarPagado(env, folio);
    ctx.waitUntil(
      confirmarPagoManual(env, pedido.telefono, folio, pedido.total).catch((err) =>
        console.error("error avisando confirmación manual", err),
      ),
    );
  }

  // Redirigir de vuelta al panel para que se vea el cambio.
  return new Response(null, { status: 303, headers: { Location: "/pedidos" } });
}

async function probarModelo(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  if (!env.ADMIN_USER || !env.ADMIN_PASSWORD) {
    return new Response("Faltan ADMIN_USER/ADMIN_PASSWORD.", { status: 503 });
  }
  if (
    !credencialesValidas(
      request.headers.get("authorization") ?? "",
      env.ADMIN_USER,
      env.ADMIN_PASSWORD,
    )
  ) {
    return new Response("Acceso restringido", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="AI test", charset="UTF-8"' },
    });
  }

  if (!env.AI) {
    return Response.json(
      { ok: false, error: "Falta el bloque \"ai\" en wrangler.jsonc" },
      { status: 500 },
    );
  }

  // Uno o varios modelos separados por coma:
  //   /ai-test?model=@cf/a/b
  //   /ai-test?model=@cf/a/b,@cf/c/d,@cf/e/f
  const lista = (
    url.searchParams.get("model")?.trim() ||
    env.AI_MODEL?.trim() ||
    "@cf/google/gemma-4-26b-a4b-it"
  )
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean)
    .slice(0, 6); // tope: cada uno es una llamada real

  // Mensaje de prueba: la tarea REAL del bot, no un "di hola".
  const mensaje =
    url.searchParams.get("msg") ||
    "quiero 3 bolsas de gomitas de toronja y 5 obleas que digan Feliz Cumple Ana";

  const system = construirSystem();

  const resultados = await Promise.all(
    lista.map(async (modelo) => {
      const inicio = Date.now();
      try {
        const crudo = await llamarModelo(env, modelo, system, mensaje);
        const lectura = validar(crudo);
        return {
          modelo,
          ms: Date.now() - inicio,
          ok: Boolean(lectura && lectura.articulos.length > 0),
          articulos: lectura?.articulos.length ?? 0,
          interpretacion: lectura,
          crudo: crudo.slice(0, 400),
        };
      } catch (err) {
        return {
          modelo,
          ms: Date.now() - inicio,
          ok: false,
          error:
            err instanceof Error ? `${err.name}: ${err.message}` : String(err),
        };
      }
    }),
  );

  // Los que funcionan, primero; entre ellos, el más rápido arriba.
  resultados.sort((a, b) => Number(b.ok) - Number(a.ok) || a.ms - b.ms);

  return Response.json({
    mensaje,
    resumen: resultados.map((r) => `${r.ok ? "OK " : "-- "}${r.ms} ms  ${r.modelo}`),
    resultados,
  });
}

function credencialesValidas(cabecera: string, usuario: string, clave: string): boolean {
  if (!cabecera.startsWith("Basic ")) return false;
  let descifrado: string;
  try {
    descifrado = atob(cabecera.slice(6));
  } catch {
    return false;
  }
  const i = descifrado.indexOf(":");
  if (i < 0) return false;
  // Comparación en tiempo constante de ambos campos juntos.
  return iguales(descifrado, `${usuario}:${clave}`);
}

function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function html(body: string): Response {
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function verifyWebhook(url: URL, env: Env): Response {
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === env.VERIFY_TOKEN && challenge) {
    return new Response(challenge, { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

async function receiveMessage(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  // Meta reintenta si no respondemos rápido con 200, así que contestamos
  // de inmediato y procesamos el mensaje "en segundo plano" con waitUntil.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const msg = extractMessage(body);
  if (msg) {
    ctx.waitUntil(
      (async () => {
        if (msg.messageId) await markReadAndTyping(env, msg.messageId);
        await handleMessage(env, msg);
      })().catch((err) => console.error("handler error", err)),
    );
  }

  return new Response("OK", { status: 200 });
}

// Saca del JSON enorme de Meta solo lo que nos importa.
function extractMessage(body: unknown): (Incoming & { messageId?: string }) | null {
  try {
    // Estructura: entry[0].changes[0].value.messages[0]
    const value = (body as any)?.entry?.[0]?.changes?.[0]?.value;
    const m = value?.messages?.[0];
    if (!m) return null; // puede ser una notificación de estado (entregado/leído): ignorar

    const base = { from: m.from as string, messageId: m.id as string | undefined };

    if (m.type === "text") return { ...base, text: m.text?.body };
    // Ubicación compartida por el cliente (respuesta a location_request).
    if (m.type === "location" && m.location) {
      return {
        ...base,
        location: {
          lat: m.location.latitude,
          lng: m.location.longitude,
          nombre: m.location.name,
          direccion: m.location.address,
        },
      };
    }

    if (m.type === "interactive") {
      const i = m.interactive;
      if (i?.type === "button_reply") return { ...base, replyId: i.button_reply?.id };
      if (i?.type === "list_reply") return { ...base, replyId: i.list_reply?.id };
      // Respuesta de un Flow: el formulario llega como JSON en texto.
      if (i?.type === "nfm_reply") {
        try {
          const datos = JSON.parse(i.nfm_reply?.response_json ?? "{}");
          return { ...base, flowData: datos };
        } catch {
          console.error("nfm_reply con JSON inválido");
          return { ...base, text: "" };
        }
      }
    }
    // Tipos que el bot no procesa: se informa cuál llegó, para responder
    // algo específico en vez de repetir el menú en silencio.
    const noSoportados = [
      "audio", "image", "sticker", "video", "document",
      "contacts", "voice", "reaction",
    ];
    if (noSoportados.includes(m.type)) {
      return { ...base, unsupported: m.type as string };
    }

    return { ...base, text: "" };
  } catch {
    return null;
  }
}
