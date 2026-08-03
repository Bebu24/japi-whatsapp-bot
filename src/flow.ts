// El cerebro del bot: recibe "qué dijo el cliente" + "en qué paso iba",
// decide qué contestar y cuál es el paso siguiente.
//
// Flujo Japi: menú → catálogo (lista de 10) → cantidad →
// (si es personalizable: texto/ocasión) → pedido → finalizar →
// "Japi te cotiza por este chat". Sin precios ni cobro en línea.

import { CATALOG, findProduct, formatMXN } from "./catalog";
import { guardarPedido, nuevoFolio } from "./db";
import { notifyBusiness } from "./notify";
import { getSession, resetSession, saveSession } from "./state";
import { createCheckoutLink } from "./stripe";
import type { Env, Session } from "./types";
import { sendButtons, sendCtaUrl, sendList, sendText } from "./whatsapp";

export interface Incoming {
  from: string;
  text?: string;
  replyId?: string;
}

export async function handleMessage(env: Env, msg: Incoming): Promise<void> {
  const session = await getSession(env, msg.from);
  const input = (msg.replyId ?? msg.text ?? "").trim();
  const lower = input.toLowerCase();

  // Comandos globales — PERO no durante la captura de personalización,
  // porque "hola" podría ser parte del mensaje que quieren en su oblea.
  if (
    session.step !== "CUSTOM" &&
    ["menu", "menú", "hola", "reiniciar", "cancelar", "empezar"].includes(lower)
  ) {
    await resetSession(env, msg.from);
    return sendWelcome(env, msg.from);
  }

  switch (session.step) {
    case "HUMAN":
      // Una persona de Japi está atendiendo: el bot no interrumpe.
      // El cliente sale escribiendo "menú" (comando global, arriba).
      return;
    case "MENU":
      return handleMenu(env, msg.from, input, session);
    case "BROWSING":
      return handleBrowsing(env, msg.from, input, session);
    case "QTY":
      return handleQty(env, msg.from, input, session);
    case "CUSTOM":
      return handleCustom(env, msg.from, input, session);
    case "CART":
      return handleCart(env, msg.from, input, session);
  }
}

// ---------- Pasos ----------

async function sendWelcome(env: Env, to: string): Promise<void> {
  await sendButtons(
    env,
    to,
    "¡Hola! 🧡 Bienvenido a *Japi — Obleas y dulces tradicionales*.\n\nObleas personalizadas, gomitas, churritos, galletas y cajas de regalo, hechos de manera artesanal. *Díselo con obleas* ✨ #diloconobleas\n\n¿Qué te gustaría hacer?",
    [
      { id: "ver-catalogo", title: "Ver catálogo" },
      { id: "hablar", title: "Hablar con Japi" },
    ],
  );
  await saveSession(env, to, { step: "MENU", cart: [], updatedAt: 0 });
}

async function handleMenu(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  if (input === "ver-catalogo") {
    await sendCatalog(env, to);
    session.step = "BROWSING";
    return saveSession(env, to, session);
  }
  if (input === "hablar") {
    session.step = "HUMAN";
    await saveSession(env, to, session);

    const humano = env.HUMAN_WHATSAPP?.trim();
    if (humano) {
      // Número dedicado: el dueño no puede contestar aquí, así que se
      // deriva al chat humano con un mensaje ya escrito.
      const saludo = encodeURIComponent(
        "¡Hola Japi! Vengo del catálogo de WhatsApp y quiero preguntarles algo:",
      );
      return sendCtaUrl(
        env,
        to,
        "¡Claro! 💬 Toca el botón y te atiende una persona del equipo de Japi.\n\nEscribe *menú* aquí cuando quieras volver al catálogo.",
        "Escribir a Japi",
        `https://wa.me/${humano}?text=${saludo}`,
      );
    }

    // Coexistencia: el equipo contesta en este mismo chat desde la app.
    return sendText(
      env,
      to,
      "¡Claro! Cuéntanos qué necesitas y el equipo de Japi te responde en breve por este mismo chat. 💬\n\nEscribe *menú* cuando quieras volver al catálogo.",
    );
  }
  return sendWelcome(env, to);
}

async function sendCatalog(env: Env, to: string): Promise<void> {
  await sendList(
    env,
    to,
    "Este es nuestro catálogo 🍬 Elige un producto para agregarlo a tu pedido:\n\n_Precios de demostración._",
    "Ver productos",
    CATALOG.map((p) => ({
      id: p.id,
      title: p.shortName.slice(0, 24),
      description: p.description.slice(0, 72),
    })),
  );
}

async function handleBrowsing(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  const product = findProduct(input);
  if (!product) {
    await sendText(env, to, "No encontré ese producto. Te muestro el catálogo otra vez:");
    return sendCatalog(env, to);
  }
  session.pendingProductId = product.id;
  session.step = "QTY";
  await saveSession(env, to, session);
  return sendButtons(
    env,
    to,
    `*${product.name}*\n${product.description}\n\n¿Cuántos quieres? Toca una opción o escribe el número.`,
    [
      { id: "qty-1", title: "1" },
      { id: "qty-2", title: "2" },
      { id: "qty-3", title: "3" },
    ],
  );
}

async function handleQty(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  const qty = parseQty(input);
  const product = session.pendingProductId
    ? findProduct(session.pendingProductId)
    : undefined;

  if (!product) return sendWelcome(env, to);
  if (!qty) {
    return sendText(env, to, "No entendí la cantidad 😅 Escribe solo el número, por ejemplo: 2");
  }

  if (product.customizable) {
    // Falta la personalización antes de agregar al pedido.
    session.pendingQty = qty;
    session.step = "CUSTOM";
    await saveSession(env, to, session);
    return sendText(
      env,
      to,
      `¡Va! ${qty} × *${product.name}* ✏️\n\nCuéntanos la personalización: ¿qué mensaje o nombre quieres, y para qué ocasión es? (cumpleaños, boda, graduación...)`,
    );
  }

  addToCart(session, product.id, product.name, qty);
  session.step = "CART";
  await saveSession(env, to, session);
  return askCartNext(env, to, session);
}

async function handleCustom(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  const product = session.pendingProductId
    ? findProduct(session.pendingProductId)
    : undefined;
  const qty = session.pendingQty ?? 1;

  if (!product) return sendWelcome(env, to);
  if (!input) {
    return sendText(
      env,
      to,
      "Escríbenos el mensaje o nombre para tu personalización, por favor ✏️",
    );
  }

  addToCart(session, product.id, product.name, qty, input);
  session.pendingProductId = undefined;
  session.pendingQty = undefined;
  session.step = "CART";
  await saveSession(env, to, session);
  return askCartNext(env, to, session);
}

async function handleCart(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  if (input === "agregar-mas") {
    session.step = "BROWSING";
    await saveSession(env, to, session);
    return sendCatalog(env, to);
  }
  if (input === "finalizar") {
    return finishOrder(env, to, session);
  }
  return askCartNext(env, to, session);
}

async function finishOrder(env: Env, to: string, session: Session): Promise<void> {
  const summary = cartSummary(session);
  const folio = nuevoFolio();

  // Modo stripe solo aplica si hay artículos con precio (no es el caso de
  // Japi hoy: todo es a cotizar). Si no hay nada cobrable, cae al cierre
  // de cotización por chat.
  if (env.ORDER_MODE === "stripe") {
    const payable = session.cart.filter((i) => i.priceMXN !== null);
    if (payable.length > 0) {
      const link = await createCheckoutLink(env, payable, to, folio);
      if (link) {
        await guardarPedido(env, folio, to, session.cart, "pendiente");
        await sendCtaUrl(
          env,
          to,
          `${summary}\n\n📄 Folio: *${folio}*\n\nToca el botón para pagar de forma segura.`,
          "Pagar ahora",
          link,
          "Pago procesado por Stripe",
        );
        // El aviso al negocio va después de responderle al cliente: si el
        // aviso falla, el cliente ya recibió lo suyo. Cuando el pago entre,
        // el webhook de Stripe mandará el segundo aviso ("PAGADO").
        await notifyBusiness(env, to, session, "pendiente de pago", folio);
        await resetSession(env, to);
        return;
      }
    }
    console.warn(
      payable.length === 0
        ? "ORDER_MODE=stripe pero ningún artículo tiene precio; cierre por chat."
        : "ORDER_MODE=stripe pero no se pudo generar el link (ver error de Stripe arriba); cierre por chat.",
    );
  }

  await guardarPedido(env, folio, to, session.cart, "cotizacion");
  await sendText(
    env,
    to,
    `${summary}\n\n📄 Folio: *${folio}*\n\n✅ *¡Pedido recibido!* El equipo de Japi te confirmará por este mismo chat la entrega y la forma de pago.\n\nGracias por tu pedido 🧡 #pontejapi`,
  );
  await notifyBusiness(env, to, session, "por confirmar", folio);
  await resetSession(env, to);
}

// ---------- Utilidades ----------

function addToCart(
  session: Session,
  productId: string,
  name: string,
  qty: number,
  note?: string,
): void {
  const product = findProduct(productId);
  // Los personalizados con nota distinta son líneas separadas a propósito
  // (dos obleas con mensajes diferentes no se deben fusionar).
  const existing = session.cart.find(
    (i) => i.productId === productId && i.note === note,
  );
  if (existing) existing.qty += qty;
  else
    session.cart.push({
      productId,
      name,
      priceMXN: product?.priceMXN ?? null,
      qty,
      note,
    });
}

function askCartNext(env: Env, to: string, session: Session) {
  return sendButtons(env, to, cartSummary(session) + "\n\n¿Agregamos algo más?", [
    { id: "agregar-mas", title: "Agregar más" },
    { id: "finalizar", title: "Finalizar pedido" },
  ]);
}

function cartSummary(session: Session): string {
  const lines = session.cart.map((i) => {
    const price =
      i.priceMXN !== null ? ` — ${formatMXN(i.qty * i.priceMXN)}` : "";
    const note = i.note ? `\n   ✏️ "${i.note}"` : "";
    return `• ${i.qty} × ${i.name}${price}${note}`;
  });
  const total = session.cart.reduce(
    (suma, i) => suma + (i.priceMXN ?? 0) * i.qty,
    0,
  );
  const pie = total > 0 ? `\n\n*Total: ${formatMXN(total)}* _(precios de demostración)_` : "";
  return `🛒 *Tu pedido:*\n${lines.join("\n")}${pie}`;
}

function parseQty(input: string): number | null {
  const m = input.match(/^qty-(\d+)$/) ?? input.match(/^(\d{1,3})$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 999 ? n : null;
}
