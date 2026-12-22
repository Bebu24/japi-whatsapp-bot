// Mensajes por la Cloud API de Meta.

import type { Env } from "./types";

const GRAPH_VERSION = "v23.0";

async function post(env: Env, payload: Record<string, unknown>): Promise<Response> {
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${env.PHONE_NUMBER_ID}/messages`;
  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
}

// El mismo número de México puede ser 52 o 521. El webhook entrega uno y el envío
// puede exigir el otro, así que ante el error 131030 se reintenta con el alterno.
function altMxNumber(to: string): string | null {
  if (to.startsWith("521") && to.length === 13) return "52" + to.slice(3); // 521… → 52…
  if (to.startsWith("52") && to.length === 12) return "521" + to.slice(2); // 52…  → 521…
  return null;
}

async function send(
  env: Env,
  label: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const res = await post(env, payload);
  if (res.ok) return true;

  const errText = await res.text();

  const to = typeof payload.to === "string" ? payload.to : null;
  if (errText.includes("131030") && to) {
    const alt = altMxNumber(to);
    if (alt) {
      console.warn(`[${label}] 131030 con "${to}" — reintentando con "${alt}"`);
      const retry = await post(env, { ...payload, to: alt });
      if (retry.ok) {
        console.log(`[${label}] OK usando el formato "${alt}"`);
        return true;
      }
      console.error(
        `WhatsApp API error [${label}] (reintento)`,
        retry.status,
        await retry.text(),
      );
      return false;
    }
  }

  // Si falla, no importa: solo son las palomitas azules.
  const level = label === "markRead" ? console.warn : console.error;
  level(`WhatsApp API error [${label}]`, res.status, errText);
  return false;
}

export async function sendText(env: Env, to: string, body: string): Promise<void> {
  await send(env, "text", { to, type: "text", text: { body } });
}

/** Máximo 3 botones, títulos de 20 caracteres. */
export async function sendButtons(
  env: Env,
  to: string,
  body: string,
  buttons: { id: string; title: string }[],
  imagenUrl?: string | null,
): Promise<void> {
  await send(env, "buttons", {
    to,
    type: "interactive",
    interactive: {
      type: "button",
      // Solo JPEG y PNG.
      ...(imagenUrl
        ? { header: { type: "image", image: { link: imagenUrl } } }
        : {}),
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

/** Máximo 10 filas por sección. */
export async function sendList(
  env: Env,
  to: string,
  body: string,
  buttonLabel: string,
  rows: { id: string; title: string; description?: string }[],
): Promise<void> {
  await send(env, "list", {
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

/** Formulario nativo. El catálogo se manda en cada mensaje, no vive en el Flow. */
export function sendFlow(
  env: Env,
  to: string,
  body: string,
  ctaLabel: string,
  datos: Record<string, unknown>,
  header?: string,
): Promise<boolean> {
  console.log(
    `[flow] enviando flow_id=${env.FLOW_ID} mode=${env.FLOW_MODE ?? "published"} productos=${
      Array.isArray(datos.productos) ? datos.productos.length : "?"
    }`,
  );
  return send(env, "flow", {
    to,
    type: "interactive",
    interactive: {
      type: "flow",
      ...(header ? { header: { type: "text", text: header } } : {}),
      body: { text: body },
      action: {
        name: "flow",
        parameters: {
          flow_message_version: "3",
          flow_token: `${to}-${Date.now()}`,
          flow_id: env.FLOW_ID,
          mode: env.FLOW_MODE ?? "published",
          flow_cta: ctaLabel.slice(0, 20),
          flow_action: "navigate",
          flow_action_payload: {
            screen: "PEDIDO",
            data: datos,
          },
        },
      },
    },
  });
}

/** Botón con enlace. Tocarlo no genera webhook. */
export async function sendCtaUrl(
  env: Env,
  to: string,
  body: string,
  buttonLabel: string,
  url: string,
  footer?: string,
): Promise<void> {
  await send(env, "cta_url", {
    to,
    type: "interactive",
    interactive: {
      type: "cta_url",
      body: { text: body },
      ...(footer ? { footer: { text: footer } } : {}),
      action: {
        name: "cta_url",
        parameters: { display_text: buttonLabel.slice(0, 20), url },
      },
    },
  });
}

/**
 * Plantilla aprobada: única forma de escribir fuera de la ventana de 24 h.
 * Los parámetros no admiten saltos de línea.
 */
export async function sendTemplate(
  env: Env,
  to: string,
  name: string,
  lang: string,
  params: string[],
): Promise<void> {
  await send(env, "template", {
    to,
    type: "template",
    template: {
      name,
      language: { code: lang },
      components: params.length
        ? [
            {
              type: "body",
              parameters: params.map((text) => ({ type: "text", text })),
            },
          ]
        : [],
    },
  });
}

/** Marca como leído y muestra "escribiendo…". */
export async function markReadAndTyping(
  env: Env,
  messageId: string,
): Promise<void> {
  await send(env, "markRead", {
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  });
}

/** Pide la ubicación al cliente con un botón nativo de WhatsApp. */
export async function sendLocationRequest(
  env: Env,
  to: string,
  body: string,
): Promise<void> {
  await send(env, "location_request", {
    to,
    type: "interactive",
    interactive: {
      type: "location_request_message",
      body: { text: body },
      action: { name: "send_location" },
    },
  });
}
