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
): Promise<string | null> {
  if (!env.STRIPE_SECRET_KEY) {
    console.error(
      "STRIPE_SECRET_KEY no está definida: no se puede generar el link de pago. " +
        "Agrégala en Settings → Variables and Secrets (clave sk_test_...).",
    );
    return null;
  }

  const params = new URLSearchParams();
  params.set("mode", "payment");
  // Página genérica de Stripe al terminar; en producción sería una página de Japi.
  params.set("success_url", "https://example.com/gracias");
  params.set("cancel_url", "https://example.com/cancelado");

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
