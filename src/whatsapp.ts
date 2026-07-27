// Envío de mensajes a través de la Cloud API de Meta.
// Todo son llamadas HTTP normales (fetch) al endpoint /messages.

import type { Env } from "./types";

const GRAPH_VERSION = "v23.0";

async function send(
  env: Env,
  label: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${env.PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
  if (!res.ok) {
    // La etiqueta dice cuál llamada falló (markRead, text, buttons, list).
    console.error(`WhatsApp API error [${label}]`, res.status, await res.text());
  }
}

/** Texto simple. */
export function sendText(env: Env, to: string, body: string) {
  return send(env, "text", { to, type: "text", text: { body } });
}

/** Botones (máximo 3). buttons = [{ id, title }] — title máx 20 caracteres. */
export function sendButtons(
  env: Env,
  to: string,
  body: string,
  buttons: { id: string; title: string }[],
) {
  return send(env, "buttons", {
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body },
      action: {
        buttons: buttons.map((b) => ({
          type: "reply",
          reply: { id: b.id, title: b.title },
        })),
      },
    },
  });
}

/** Lista desplegable (máximo 10 filas por sección). */
export function sendList(
  env: Env,
  to: string,
  body: string,
  buttonLabel: string,
  rows: { id: string; title: string; description?: string }[],
) {
  return send(env, "list", {
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body },
      action: {
        button: buttonLabel,
        sections: [{ title: "Catálogo", rows }],
      },
    },
  });
}

/** Marca el mensaje entrante como leído (palomitas azules). */
export function markRead(env: Env, messageId: string) {
  return send(env, "markRead", { status: "read", message_id: messageId });
}
