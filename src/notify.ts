// Aviso al negocio cuando entra un pedido.
// Con NOTIFY_TEMPLATE_NAME usa una plantilla aprobada. Sin ella manda texto
// libre, que solo llega si el negocio escribió en las últimas 24 h.

import { formatMXN } from "./catalog";
import { textoEntrega } from "./flow";
import { TEXTOS } from "./site";
import type { Env, Session } from "./types";
import { sendTemplate, sendText } from "./whatsapp";

/** 521XXXXXXXXXX y 52XXXXXXXXXX son la misma línea. */
function mismoNumero(a: string, b: string): boolean {
  const limpia = (n: string) =>
    n.startsWith("521") && n.length === 13 ? "52" + n.slice(3) : n;
  return limpia(a) === limpia(b);
}

/** Lo dispara el webhook de Stripe. */
export async function notifyPaid(
  env: Env,
  customerPhone: string,
  pedido: string,
  montoTexto: string,
  folio = "",
): Promise<void> {
  const destino = env.BUSINESS_WHATSAPP?.trim();
  if (!destino) return;

  await sendText(
    env,
    destino,
    `💰 *Pedido PAGADO*${folio ? ` · ${folio}` : ""}\n\nCliente: wa.me/${customerPhone}\n\n${pedido}\n\n` +
      `*Cobrado: ${montoTexto || "ver Stripe"}*\n\n_Modo de prueba: no es dinero real._`,
  );
}

export async function notifyBusiness(
  env: Env,
  customerPhone: string,
  session: Session,
  estado: "pendiente de pago" | "por confirmar" = "por confirmar",
  folio = "",
): Promise<void> {
  const destino = env.BUSINESS_WHATSAPP?.trim();
  if (!destino) return;

  if (mismoNumero(destino, customerPhone)) {
    console.warn(
      "BUSINESS_WHATSAPP es el mismo número del cliente: el aviso caerá en la " +
        "misma conversación. Para la demo, usa el número de otra persona.",
    );
  }

  const total = session.cart.reduce(
    (suma, i) => suma + (i.priceMXN ?? 0) * i.qty,
    0,
  );
  const totalTexto = total > 0 ? formatMXN(total) : "a cotizar";

  if (env.NOTIFY_TEMPLATE_NAME) {
    // Los parámetros de plantilla no admiten saltos de línea.
    const enUnaLinea = session.cart
      .map((i) => {
        const nota = i.note ? ` (${i.note})` : "";
        return `${i.qty}x ${i.name}${nota}`;
      })
      .join(" · ")
      .replace(/\s+/g, " ");

    await sendTemplate(
      env,
      destino,
      env.NOTIFY_TEMPLATE_NAME,
      env.NOTIFY_TEMPLATE_LANG ?? "es_MX",
      [customerPhone, enUnaLinea, totalTexto],
    );
    return;
  }

  const lineas = session.cart.map((i) => {
    const importe = i.priceMXN !== null ? ` — ${formatMXN(i.qty * i.priceMXN)}` : "";
    const nota = i.note ? `\n   ✏️ "${i.note}"` : "";
    return `• ${i.qty} × ${i.name}${importe}${nota}`;
  });

  await sendText(
    env,
    destino,
    `🔔 *Pedido nuevo* (${estado})${folio ? `\n📄 Pedido: ${folio}` : ""}\n\nCliente: wa.me/${customerPhone}\n\n${lineas.join("\n")}\n\n*Total: ${totalTexto}*${textoEntrega(session)}\n\n_Precios de demostración._`,
  );
}


/** Pago confirmado desde el panel. Devuelve false si no se pudo avisar. */
export async function confirmarPagoManual(
  env: Env,
  telefonoCliente: string,
  folio: string,
  total: number,
): Promise<void> {
  await sendText(
    env,
    telefonoCliente,
    `✅ *¡Pago confirmado!* Recibimos tu pago de ${formatMXN(total)}.\n\n` +
      `📄 Número de pedido: *${folio}*\n\n${TEXTOS.pagoConfirmado}`,
  );
}
