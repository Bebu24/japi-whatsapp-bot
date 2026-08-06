// Aviso al negocio cuando entra un pedido.
//
// Sin esto, el pedido termina bonito en el chat del cliente y nadie del
// negocio se entera. El destino es BUSINESS_WHATSAPP (una variable), así
// que al vender el sistema se cambia el número y ya — no se toca el código.
//
// Dos caminos:
//  - Con NOTIFY_TEMPLATE_NAME: manda una plantilla aprobada por Meta.
//    Funciona SIEMPRE. Es lo que se usa en producción.
//  - Sin ella: manda texto libre. Solo llega si el negocio le escribió al
//    bot en las últimas 24 h. Sirve para probar rápido, no para producción.

import { formatMXN } from "./catalog";
import { textoEntrega } from "./flow";
import { TEXTOS } from "./site";
import type { Env, Session } from "./types";
import { sendTemplate, sendText } from "./whatsapp";

/** 521XXXXXXXXXX y 52XXXXXXXXXX son la misma línea mexicana. */
function mismoNumero(a: string, b: string): boolean {
  const limpia = (n: string) =>
    n.startsWith("521") && n.length === 13 ? "52" + n.slice(3) : n;
  return limpia(a) === limpia(b);
}

/** Aviso de que un pedido ya fue PAGADO (lo dispara el webhook de Stripe). */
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
  if (!destino) return; // sin destino configurado: no se avisa a nadie

  // México entrega el número del cliente como 521XXXXXXXXXX y en la
  // configuración se escribe 52XXXXXXXXXX: hay que comparar normalizado.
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
    // Los parámetros de plantilla no admiten saltos de línea: todo va
    // en una sola línea, separado por " · ".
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


/**
 * Confirmación de pago hecha a mano desde el panel (transferencia, CoDi,
 * efectivo). Devuelve false si no se pudo avisar al cliente.
 */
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
