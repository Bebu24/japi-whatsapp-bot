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
import type { Env, Session } from "./types";
import { sendTemplate, sendText } from "./whatsapp";

export async function notifyBusiness(
  env: Env,
  customerPhone: string,
  session: Session,
): Promise<void> {
  const destino = env.BUSINESS_WHATSAPP?.trim();
  if (!destino) return; // sin destino configurado: no se avisa a nadie

  if (destino === customerPhone) {
    // Evita que el "negocio" se mande el aviso a sí mismo si en la demo
    // ambos números son el mismo.
    console.warn("BUSINESS_WHATSAPP es el mismo número del cliente; no se avisa.");
    return;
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
    `🔔 *Pedido nuevo*\n\nCliente: wa.me/${customerPhone}\n\n${lineas.join("\n")}\n\n*Total: ${totalTexto}*\n\n_Precios de demostración._`,
  );
}
