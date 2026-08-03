// Punto de entrada del Worker.
// - GET  /webhook : Meta lo llama UNA vez al configurar, para verificar que
//                   el endpoint es tuyo (te manda un reto y hay que devolverlo).
// - POST /webhook : Meta lo llama cada vez que alguien le escribe al bot.

import { handleMessage, type Incoming } from "./flow";
import { listarPedidos } from "./db";
import { PAGINA_CANCELADO, PAGINA_GRACIAS, paginaPedidos } from "./pages";
import { handleStripeWebhook } from "./stripe-webhook";
export { Conversation } from "./conversation";
import type { Env } from "./types";
import { markRead } from "./whatsapp";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Páginas de retorno del checkout de Stripe.
    if (url.pathname === "/gracias") return html(PAGINA_GRACIAS);
    if (url.pathname === "/cancelado") return html(PAGINA_CANCELADO);

    // Panel de pedidos del negocio (protegido).
    if (url.pathname === "/pedidos") return panelPedidos(request, env);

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
        if (msg.messageId) await markRead(env, msg.messageId);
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

    // DIAGNÓSTICO TEMPORAL: imprime el número tal cual lo entrega Meta,
    // para comparar contra la lista de destinatarios permitidos.
    // Quitar esta línea cuando el piloto quede estable (registra un dato
    // personal del cliente en los logs).
    console.log("mensaje entrante de:", m.from);

    const base = { from: m.from as string, messageId: m.id as string | undefined };

    if (m.type === "text") return { ...base, text: m.text?.body };
    if (m.type === "interactive") {
      const i = m.interactive;
      if (i?.type === "button_reply") return { ...base, replyId: i.button_reply?.id };
      if (i?.type === "list_reply") return { ...base, replyId: i.list_reply?.id };
    }
    // Otros tipos (audio, imagen, sticker…): responder con ayuda genérica.
    return { ...base, text: "" };
  } catch {
    return null;
  }
}
