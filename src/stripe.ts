// Genera un link de pago de Stripe (Checkout Session) con el monto exacto
// del carrito. Con la clave sk_test_... todo es simulado: se paga con la
// tarjeta de prueba 4242 4242 4242 4242, sin dinero real.
//
// No usamos el SDK de Stripe: su API acepta llamadas HTTP directas con
// formato de formulario, que es más ligero para un Worker.

import type { CartItem, Env } from "./types";

export async function createCheckoutLink(
  env: Env,
  cart: CartItem[],
  customerPhone: string,
  folio: string,
): Promise<string | null> {
  if (!env.PUBLIC_BASE_URL) {
    console.error("PUBLIC_BASE_URL no está definida en wrangler.jsonc.");
    return null;
  }
  if (!env.STRIPE_SECRET_KEY) {
    console.error(
      "STRIPE_SECRET_KEY no está definida: no se puede generar el link de pago. " +
        "Agrégala en Settings → Variables and Secrets (clave sk_test_...).",
    );
    return null;
  }

  const params = new URLSearchParams();
  params.set("mode", "payment");
  // Páginas de retorno servidas por el propio Worker (ver src/index.ts).
  const base = (env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
  params.set("success_url", `${base}/gracias`);
  params.set("cancel_url", `${base}/cancelado`);

  cart.forEach((item, i) => {
    params.set(`line_items[${i}][quantity]`, String(item.qty));
    params.set(`line_items[${i}][price_data][currency]`, "mxn");
    params.set(
      `line_items[${i}][price_data][product_data][name]`,
      item.name,
    );
    // Stripe trabaja en centavos. Los items sin precio (null) no deben
    // llegar aquí — flow.ts los filtra antes.
    params.set(
      `line_items[${i}][price_data][unit_amount]`,
      String(Math.round((item.priceMXN ?? 0) * 100)),
    );
  });

  // La metadata viaja con la sesión y vuelve en el webhook: es como el bot
  // sabe a quién confirmarle el pago (para entonces el carrito ya se borró).
  const resumen = cart
    .map((i) => `${i.qty}x ${i.name}${i.note ? ` (${i.note})` : ""}`)
    .join(" · ")
    .replace(/\s+/g, " ");
  const total = cart.reduce((suma, i) => suma + (i.priceMXN ?? 0) * i.qty, 0);

  params.set("metadata[whatsapp]", customerPhone);
  params.set("metadata[folio]", folio);
  params.set("metadata[pedido]", resumen.slice(0, 500)); // límite de Stripe
  params.set("metadata[total]", String(total));

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  if (!res.ok) {
    console.error("Stripe error", res.status, await res.text());
    return null;
  }
  const session = (await res.json()) as { url?: string };
  return session.url ?? null;
}
