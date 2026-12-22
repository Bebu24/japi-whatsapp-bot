// Confirma el pago al cliente y al negocio.
// La firma se verifica antes de usar el evento.

import { marcarPagado } from "./db";
import { notifyPaid } from "./notify";
import { TEXTOS } from "./site";
import type { Env } from "./types";
import { sendText } from "./whatsapp";

const TOLERANCIA_SEGUNDOS = 300; // rechaza eventos viejos

export async function handleStripeWebhook(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    console.error("STRIPE_WEBHOOK_SECRET no está definida: webhook rechazado.");
    return new Response("Not configured", { status: 500 });
  }

  const firma = request.headers.get("stripe-signature");
  if (!firma) return new Response("Missing signature", { status: 400 });

  // La firma se calcula sobre el texto sin parsear.
  const cuerpo = await request.text();

  if (!(await firmaValida(cuerpo, firma, env.STRIPE_WEBHOOK_SECRET))) {
    console.error("Firma de Stripe inválida: evento descartado.");
    return new Response("Invalid signature", { status: 400 });
  }

  let evento: any;
  try {
    evento = JSON.parse(cuerpo);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  if (evento?.type === "checkout.session.completed") {
    const meta = evento?.data?.object?.metadata ?? {};
    const telefono: string | undefined = meta.whatsapp;
    const pedido: string = meta.pedido ?? "";
    const total: string = meta.total ?? "";
    const folio: string = meta.folio ?? "";

    if (telefono) {
      // Se responde 200 primero; si no, Stripe reintenta y el mensaje se duplica.
      ctx.waitUntil(
        confirmarPago(env, telefono, pedido, total, folio).catch((err) =>
          console.error("error confirmando pago", err),
        ),
      );
    } else {
      console.warn("checkout.session.completed sin metadata whatsapp.");
    }
  }

  return new Response("OK", { status: 200 });
}

async function confirmarPago(
  env: Env,
  telefono: string,
  pedido: string,
  total: string,
  folio: string,
): Promise<void> {
  await marcarPagado(env, folio);

  const montoTexto = total
    ? new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: "MXN",
        minimumFractionDigits: 0,
      }).format(Number(total))
    : "";

  await sendText(
    env,
    telefono,
    `✅ *¡Pago confirmado!* Recibimos tu pago${montoTexto ? ` de ${montoTexto}` : ""}.\n\n` +
      `${folio ? `📄 Número de pedido: *${folio}*\n\n` : ""}` +
      `${pedido ? `🛒 ${pedido}\n\n` : ""}` +
      TEXTOS.pagoConfirmado,
  );

  await notifyPaid(env, telefono, pedido, montoTexto, folio);
}

/** Stripe-Signature: t=<timestamp>,v1=<HMAC-SHA256 de "timestamp.cuerpo"> */
async function firmaValida(
  cuerpo: string,
  cabecera: string,
  secreto: string,
): Promise<boolean> {
  const partes = new Map<string, string>();
  for (const trozo of cabecera.split(",")) {
    const i = trozo.indexOf("=");
    if (i > 0) partes.set(trozo.slice(0, i).trim(), trozo.slice(i + 1).trim());
  }

  const t = partes.get("t");
  const v1 = partes.get("v1");
  if (!t || !v1) return false;

  const edad = Math.abs(Date.now() / 1000 - Number(t));
  if (!Number.isFinite(edad) || edad > TOLERANCIA_SEGUNDOS) {
    console.error("Evento de Stripe fuera de la ventana de tolerancia.");
    return false;
  }

  const codificador = new TextEncoder();
  const llave = await crypto.subtle.importKey(
    "raw",
    codificador.encode(secreto),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const firmado = await crypto.subtle.sign(
    "HMAC",
    llave,
    codificador.encode(`${t}.${cuerpo}`),
  );
  const esperada = [...new Uint8Array(firmado)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return comparacionSegura(esperada, v1);
}

/** Compara en tiempo constante. */
function comparacionSegura(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) {
    diferencia |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diferencia === 0;
}
