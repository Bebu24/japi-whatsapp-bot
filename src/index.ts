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

    if (url.pathname === "/gracias") return html(PAGINA_GRACIAS);
    if (url.pathname === "/cancelado") return html(PAGINA_CANCELADO);

    // Compara modelos de IA: /ai-test?model=@cf/a/b,@cf/c/d
    if (url.pathname === "/ai-test") return probarModelo(request, env, url);

    if (url.pathname === "/pedidos") return panelPedidos(request, env);
    if (url.pathname === "/pedidos/confirmar") {
      return confirmarPedido(request, env, ctx);
    }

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

/** Panel de pedidos con autenticación básica. Sin credenciales, la ruta no existe. */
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

/** Confirma un pago manual (transferencia, CoDi, efectivo) y avisa al cliente. */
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

  // Si ya estaba pagado, no se avisa otra vez.
  if (pedido.estado !== "pagado") {
    await marcarPagado(env, folio);
    ctx.waitUntil(
      confirmarPagoManual(env, pedido.telefono, folio, pedido.total).catch((err) =>
        console.error("error avisando confirmación manual", err),
      ),
    );
  }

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

  const lista = (
    url.searchParams.get("model")?.trim() ||
    env.AI_MODEL?.trim() ||
    "@cf/google/gemma-4-26b-a4b-it"
  )
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean)
    .slice(0, 6); // cada modelo es una llamada real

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
  // Comparación en tiempo constante.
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
  // Se responde 200 de inmediato para que Meta no reintente.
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

function extractMessage(body: unknown): (Incoming & { messageId?: string }) | null {
  try {
    // entry[0].changes[0].value.messages[0]
    const value = (body as any)?.entry?.[0]?.changes?.[0]?.value;
    const m = value?.messages?.[0];
    if (!m) return null; // También llegan avisos de entregado o leído.

    const base = { from: m.from as string, messageId: m.id as string | undefined };

    if (m.type === "text") return { ...base, text: m.text?.body };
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
      // El formulario llega como JSON en texto.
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
