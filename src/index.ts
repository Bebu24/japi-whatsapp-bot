// Punto de entrada del Worker.
// - GET  /webhook : Meta lo llama UNA vez al configurar, para verificar que
//                   el endpoint es tuyo (te manda un reto y hay que devolverlo).
// - POST /webhook : Meta lo llama cada vez que alguien le escribe al bot.

import { handleMessage, type Incoming } from "./flow";
import type { Env } from "./types";
import { markRead } from "./whatsapp";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/webhook") {
      return new Response("japi-whatsapp-bot OK", { status: 200 });
    }

    if (request.method === "GET") return verifyWebhook(url, env);
    if (request.method === "POST") return receiveMessage(request, env, ctx);
    return new Response("Method not allowed", { status: 405 });
  },
} satisfies ExportedHandler<Env>;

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

    const base = {
      from: normalizeMxNumber(m.from as string),
      messageId: m.id as string | undefined,
    };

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

// WhatsApp entrega los celulares mexicanos como 521XXXXXXXXXX (con un "1"
// extra tras el 52), pero la API de envío y la lista de destinatarios de
// prueba usan 52XXXXXXXXXX. Sin esta normalización, las respuestas rebotan
// con el error (#131030) "Recipient phone number not in allowed list".
function normalizeMxNumber(from: string): string {
  if (from.startsWith("521") && from.length === 13) {
    return "52" + from.slice(3);
  }
  return from;
}
