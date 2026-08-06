// Envío de mensajes a través de la Cloud API de Meta.
// Todo son llamadas HTTP normales (fetch) al endpoint /messages.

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

// México (y Argentina, Brasil) tienen dos formas válidas del mismo número:
// con y sin el dígito extra después del código de país (52 vs 521). WhatsApp
// entrega una forma en el webhook y la API de envío puede exigir la otra —
// depende de cuándo se registró esa cuenta de WhatsApp. Como no es predecible,
// enviamos con el número tal cual llegó y, si Meta responde 131030
// ("Recipient phone number not in allowed list"), reintentamos con la
// forma alterna.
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

  // Reintento con el formato alterno del número mexicano.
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

  // markRead es cosmético (palomitas azules); si falla no rompe nada.
  const level = label === "markRead" ? console.warn : console.error;
  level(`WhatsApp API error [${label}]`, res.status, errText);
  return false;
}

/** Texto simple. */
export async function sendText(env: Env, to: string, body: string): Promise<void> {
  await send(env, "text", { to, type: "text", text: { body } });
}

/** Botones (máximo 3). buttons = [{ id, title }] — title máx 20 caracteres. */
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
      // WhatsApp solo acepta JPEG y PNG aquí (WebP es solo para stickers).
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

/** Lista desplegable (máximo 10 filas por sección). */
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

/**
 * Mensaje con Flow: abre un formulario nativo dentro de WhatsApp.
 * Los datos dinámicos (catálogo, cantidades) viajan en flow_action_payload,
 * así el Flow publicado no lleva productos escritos dentro: la fuente de
 * verdad sigue siendo src/catalog.ts.
 */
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
          // Identifica la conversación al recibir la respuesta.
          flow_token: `${to}-${Date.now()}`,
          flow_id: env.FLOW_ID,
          // "draft" permite probar antes de publicar el Flow.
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

/**
 * Mensaje con botón de enlace (Call-To-Action URL).
 * Meta mapea la URL a un botón, así el cliente no ve el enlace crudo
 * —que en el caso de Stripe es larguísimo y da desconfianza—.
 * Ojo: tocar este botón NO genera webhook; el cliente sale al navegador.
 */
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
 * Mensaje de plantilla (aprobada por Meta). Es la única forma de escribirle
 * a alguien fuera de la ventana de 24 h — por eso el aviso de pedidos al
 * negocio la necesita en producción.
 * OJO: los parámetros de plantilla NO admiten saltos de línea; el llamador
 * debe mandar cada parámetro en una sola línea.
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

/**
 * Marca el mensaje como leído y muestra "escribiendo…" al cliente.
 * El indicador dura hasta 25 segundos o hasta que se envía la respuesta,
 * lo que ocurra primero — como el bot contesta en menos de un segundo,
 * solo se alcanza a ver un parpadeo, que es justo lo natural.
 */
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
