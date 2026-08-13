// El cerebro del bot: recibe "qué dijo el cliente" + "en qué paso iba",
// decide qué contestar y cuál es el paso siguiente.
//
// Todos los textos viven en src/site.ts (TEXTOS). Aquí solo hay lógica.

import { interpretar, type ArticuloDetectado } from "./ai";
import { CATALOG, findProduct, formatMXN, imagenUrl, type Product } from "./catalog";
import { guardarPedido, nuevoFolio } from "./db";
import { estaAbierto, proximaApertura } from "./hours";
import { notifyBusiness } from "./notify";
import { SITE, TEXTOS } from "./site";
import { esMensajeRepetido, getSession, resetSession, saveSession } from "./state";
import { createCheckoutLink } from "./stripe";
import type { Env, Session } from "./types";
import {
  sendButtons,
  sendCtaUrl,
  sendFlow,
  sendList,
  sendLocationRequest,
  sendText,
} from "./whatsapp";

export interface Incoming {
  from: string;
  messageId?: string;
  text?: string;
  replyId?: string;
  /** Respuesta de un Flow (formulario nativo). */
  flowData?: Record<string, unknown>;
  /** Ubicación compartida por el cliente. */
  location?: { lat: number; lng: number; nombre?: string; direccion?: string };
  /** Tipo de mensaje que el bot no puede procesar (audio, imagen…). */
  unsupported?: string;
}

export async function handleMessage(env: Env, msg: Incoming): Promise<void> {
  // Descarta reintentos de Meta: sin esto un mismo mensaje podría generar
  // dos pedidos.
  if (msg.messageId && (await esMensajeRepetido(env, msg.from, msg.messageId))) {
    console.log("mensaje repetido descartado:", msg.messageId);
    return;
  }

  const session = await getSession(env, msg.from);

  // Un Flow puede llegar en cualquier paso: se atiende primero.
  if (msg.flowData) return handleFlowReply(env, msg.from, msg.flowData, session);

  const input = (msg.replyId ?? msg.text ?? "").trim();
  const lower = input.toLowerCase();

  // Audio, imagen, sticker, etc.: se explica en vez de repetir el menú.
  if (msg.unsupported) {
    return responderNoSoportado(env, msg.from, msg.unsupported, session);
  }

  // Una ubicación compartida solo tiene sentido en el paso de entrega.
  if (msg.location && session.step === "DELIVERY") {
    return handleDelivery(env, msg.from, "", session, msg.location);
  }

  // Comandos globales — pero NO durante la captura de personalización,
  // porque "hola" podría ser parte del mensaje que quieren en su oblea.
  if (
    session.step !== "CUSTOM" &&
    ["menu", "menú", "hola", "reiniciar", "cancelar", "empezar"].includes(lower)
  ) {
    await resetSession(env, msg.from);
    return sendWelcome(env, msg.from);
  }

  // Interpretación de lenguaje natural. Se intenta en los pasos donde el
  // cliente razonablemente escribiría un pedido, y NUNCA en CUSTOM (ahí el
  // texto ES la personalización) ni en HUMAN (el bot no interrumpe).
  const pasosConIA = ["MENU", "BROWSING", "CART"];
  if (
    input &&
    !msg.replyId && // los botones nunca pasan por la IA
    !esIdDeBoton(input) &&
    !findProduct(input) &&
    pasosConIA.includes(session.step)
  ) {
    const entendido = await intentarConIA(env, msg.from, input, session);
    if (entendido) return;
  }

  switch (session.step) {
    case "HUMAN":
      // Una persona del negocio está atendiendo: el bot no interrumpe.
      return;
    case "MENU":
      return handleMenu(env, msg.from, input, session);
    case "BROWSING":
      return handleBrowsing(env, msg.from, input, session);
    case "QTY":
      return handleQty(env, msg.from, input, session);
    case "CUSTOM":
      return handleCustom(env, msg.from, input, session);
    case "VARIANT":
      return handleVariant(env, msg.from, input, session);
    case "REMOVE":
      return handleRemove(env, msg.from, input, session);
    case "CART":
      return handleCart(env, msg.from, input, session);
    case "DELIVERY":
      return handleDelivery(env, msg.from, input, session, msg.location);
    case "PAYMENT":
      return handlePayment(env, msg.from, input, session);
  }
}

// ---------- Pasos ----------

async function sendWelcome(env: Env, to: string): Promise<void> {
  // Fuera de horario se avisa, pero se sigue tomando el pedido.
  const aviso = estaAbierto()
    ? ""
    : `\n\n${TEXTOS.fueraDeHorario} ${proximaApertura()}.`;

  await sendButtons(env, to, TEXTOS.bienvenida + aviso, [
    { id: "ver-catalogo", title: TEXTOS.menuVerCatalogo },
    { id: "hablar", title: TEXTOS.menuHablar },
  ]);
  await saveSession(env, to, { step: "MENU", cart: [], updatedAt: 0 });
}

async function handleMenu(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  if (input === "ver-catalogo") {
    await sendCatalog(env, to, session);
    session.step = "BROWSING";
    return saveSession(env, to, session);
  }
  if (input === "hablar") {
    session.step = "HUMAN";
    await saveSession(env, to, session);

    const humano = env.HUMAN_WHATSAPP?.trim();
    if (humano) {
      // Número dedicado: el dueño no puede contestar aquí, se deriva.
      const saludo = encodeURIComponent(TEXTOS.atencionHumanaSaludo);
      return sendCtaUrl(
        env,
        to,
        TEXTOS.atencionHumanaDerivada,
        TEXTOS.atencionHumanaBoton,
        `https://wa.me/${humano}?text=${saludo}`,
      );
    }
    // Coexistencia: el equipo contesta en este mismo chat.
    return sendText(env, to, TEXTOS.atencionHumana);
  }

  // Un id de botón que existe en el bot pero no aplica a este paso: viene
  // de un mensaje viejo (por ejemplo, de un pedido que ya se cerró).
  if (esIdDeBoton(input)) {
    return sendButtons(env, to, TEXTOS.botonExpirado, [
      { id: "ver-catalogo", title: TEXTOS.menuVerCatalogo },
      { id: "hablar", title: TEXTOS.menuHablar },
    ]);
  }

  // No se entendió: se ofrece el menú sin repetir la bienvenida completa,
  // salvo que sea el primer mensaje de la conversación.
  if (input && session.updatedAt > 0) {
    return sendButtons(env, to, TEXTOS.noEntendi, [
      { id: "ver-catalogo", title: TEXTOS.menuVerCatalogo },
      { id: "hablar", title: TEXTOS.menuHablar },
    ]);
  }

  return sendWelcome(env, to);
}

/**
 * Interpreta un mensaje escrito y arma el pedido.
 * Devuelve true si logró hacer algo con él.
 *
 * El modelo solo entrega datos; todo lo que el cliente ve lo genera este
 * código con los precios de catalog.ts y los textos de site.ts.
 */
async function intentarConIA(
  env: Env,
  to: string,
  mensaje: string,
  session: Session,
): Promise<boolean> {
  const lectura = await interpretar(env, mensaje);
  if (!lectura) return false;

  // Es una pregunta, no un pedido: se deriva a una persona en vez de
  // improvisar una respuesta.
  if (lectura.esPregunta && lectura.articulos.length === 0) {
    await sendButtons(env, to, TEXTOS.iaPregunta, [
      { id: "hablar", title: TEXTOS.menuHablar },
      { id: "ver-catalogo", title: TEXTOS.menuVerCatalogo },
    ]);
    return true;
  }

  if (lectura.articulos.length === 0) return false;

  // Se agregan los artículos completos; los que les falte algo se
  // preguntan por chat como siempre.
  const pendientes: ArticuloDetectado[] = [];

  for (const art of lectura.articulos) {
    const producto = findProduct(art.productId);
    if (!producto) continue;

    const faltaVariante = Boolean(producto.variantes) && !art.variante;
    const faltaPersonalizacion = producto.customizable && !art.personalizacion;

    if (faltaVariante || faltaPersonalizacion) {
      pendientes.push(art);
      continue;
    }

    addToCart(
      session,
      producto.id,
      producto.name,
      art.cantidad,
      art.personalizacion,
      art.variante,
    );
  }

  // Si algo quedó incompleto, se pregunta DE INMEDIATO — aunque ya se hayan
  // agregado otros artículos al pedido. (Antes se descartaban los pendientes
  // cuando el carrito no estaba vacío: el cliente pedía "4 bolsas de gomitas"
  // sin sabor y el bot no preguntaba nada.)
  if (pendientes.length > 0) {
    const art = pendientes[0];
    const producto = findProduct(art.productId)!;

    // Si además se agregó algo, se confirma antes de preguntar, para que el
    // cliente vea que sí se registró.
    if (session.cart.length > 0) {
      await sendText(env, to, TEXTOS.iaParcial);
    }

    session.pendingProductId = producto.id;
    session.pendingQty = art.cantidad;
    session.pendingVariant = art.variante;

    if (producto.variantes && !art.variante) {
      session.step = "VARIANT";
      await saveSession(env, to, session);
      await preguntarVariante(env, to, producto);
      return true;
    }

    session.step = "CUSTOM";
    await saveSession(env, to, session);
    await sendText(
      env,
      to,
      `¡Va! ${art.cantidad} × *${producto.name}* ✏️\n\n` +
        (producto.promptPersonalizacion ?? TEXTOS.pedirPersonalizacion),
    );
    return true;
  }

  if (session.cart.length === 0) return false;

  session.step = "CART";
  await saveSession(env, to, session);
  await sendText(env, to, TEXTOS.iaEntendido);
  await askCartNext(env, to, session);
  return true;
}

/** ¿El texto parece el id de un botón o fila de lista del bot? */
function esIdDeBoton(input: string): boolean {
  return (
    /^(qty|var|del|entrega|pago)-/.test(input) ||
    ["agregar-mas", "finalizar", "quitar", "ver-catalogo", "hablar"].includes(input)
  );
}

async function responderNoSoportado(
  env: Env,
  to: string,
  tipo: string,
  session: Session,
): Promise<void> {
  // En atención humana el bot no interrumpe, ni siquiera para esto.
  if (session.step === "HUMAN") return;

  const texto =
    tipo === "audio" || tipo === "voice"
      ? TEXTOS.noSoportadoAudio
      : tipo === "image" || tipo === "sticker" || tipo === "video"
        ? TEXTOS.noSoportadoImagen
        : TEXTOS.noSoportadoGenerico;

  await sendText(env, to, texto);

  // Si estaba a media captura de personalización, se le repite qué falta
  // para que no quede colgado.
  if (session.step === "CUSTOM") {
    const product = session.pendingProductId
      ? findProduct(session.pendingProductId)
      : undefined;
    if (product) {
      await sendText(
        env,
        to,
        product.promptPersonalizacion ?? TEXTOS.pedirPersonalizacion,
      );
    }
  }
}

async function sendCatalog(
  env: Env,
  to: string,
  session?: Session,
): Promise<void> {
  // Si ya hay un pedido en curso, se recuerda: de lo contrario parece que
  // se perdió (sobre todo si el cliente vuelve un rato después).
  const n = session?.cart.length ?? 0;
  const encabezado =
    n > 0
      ? TEXTOS.catalogoConPedido.replace(
          "{articulos}",
          n === 1 ? "1 artículo" : `${n} artículos`,
        )
      : TEXTOS.catalogoEncabezado;

  // Con FLOW_ID configurado: formulario nativo (producto + cantidad +
  // personalización en una sola pantalla). Sin él: lista interactiva.
  if (env.FLOW_ID) {
    const enviado = await sendFlow(
      env,
      to,
      (n > 0 ? encabezado : TEXTOS.flowCuerpo) + TEXTOS.catalogoNotaPrecios,
      TEXTOS.flowBoton,
      {
        // El catálogo viaja aquí: el Flow publicado no lo lleva dentro.
        productos: CATALOG.map((p) => ({
          id: p.id,
          title: p.shortName.slice(0, 30),
          description:
            p.priceMXN !== null ? formatMXN(p.priceMXN) : "Precio a consultar",
        })),
        cantidades: Array.from({ length: 10 }, (_, i) => ({
          id: String(i + 1),
          title: String(i + 1),
        })),
      },
      TEXTOS.flowEncabezado,
    );
    // Si el Flow no se pudo enviar (ID inválido, no publicado, etc.),
    // se cae a la lista interactiva en vez de dejar al cliente sin nada.
    if (enviado) return;
    console.warn("El Flow falló; usando la lista interactiva de respaldo.");
  }

  await sendList(
    env,
    to,
    encabezado + TEXTOS.catalogoNotaPrecios,
    TEXTOS.catalogoBoton,
    CATALOG.map((p) => ({
      id: p.id,
      title: p.shortName.slice(0, 24),
      description: (p.priceMXN !== null
        ? `${formatMXN(p.priceMXN)} — ${p.description}`
        : p.description
      ).slice(0, 72),
    })),
  );
}

async function handleBrowsing(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  // Los botones del menú siguen funcionando aquí: si el catálogo no se
  // pudo mostrar (p. ej. un Flow en WhatsApp Web, que no los soporta),
  // el cliente no queda atrapado en un paso sin salida.
  if (input === "ver-catalogo") return sendCatalog(env, to, session);
  if (input === "hablar") {
    session.step = "MENU";
    await saveSession(env, to, session);
    return handleMenu(env, to, input, session);
  }

  const product = findProduct(input);
  if (!product) {
    // En vez de repetir el catálogo indefinidamente, se ofrece salida.
    session.step = "MENU";
    await saveSession(env, to, session);
    return sendButtons(env, to, TEXTOS.noEntendi, [
      { id: "ver-catalogo", title: TEXTOS.menuVerCatalogo },
      { id: "hablar", title: TEXTOS.menuHablar },
    ]);
  }
  session.pendingProductId = product.id;
  session.pendingVariant = undefined;

  // Si el producto tiene variantes (p. ej. sabor), se elige antes que la
  // cantidad: cada unidad es de un solo sabor.
  if (product.variantes) {
    session.step = "VARIANT";
    await saveSession(env, to, session);
    return preguntarVariante(env, to, product);
  }

  session.step = "QTY";
  await saveSession(env, to, session);

  const precio =
    product.priceMXN !== null ? `\nPrecio: ${formatMXN(product.priceMXN)}` : "";

  return sendButtons(
    env,
    to,
    `*${product.name}*\n${product.description}${precio}\n\n${TEXTOS.pedirCantidad}`,
    [
      { id: "qty-1", title: "1" },
      { id: "qty-2", title: "2" },
      { id: "qty-3", title: "3" },
    ],
    imagenUrl(env.PUBLIC_BASE_URL, product),
  );
}

function preguntarVariante(env: Env, to: string, product: Product) {
  const v = product.variantes!;
  return sendList(
    env,
    to,
    `*${product.name}*\n${product.description}\n\n${TEXTOS.pedirVariante.replace("{etiqueta}", v.etiqueta.toLowerCase())}`,
    v.etiqueta,
    v.opciones.map((op, i) => ({ id: `var-${i}`, title: op.slice(0, 24) })),
  );
}

async function handleVariant(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  const product = session.pendingProductId
    ? findProduct(session.pendingProductId)
    : undefined;
  if (!product?.variantes) return sendWelcome(env, to);

  const m = input.match(/^var-(\d+)$/);
  const opcion = m ? product.variantes.opciones[Number(m[1])] : undefined;
  if (!opcion) return preguntarVariante(env, to, product);

  session.pendingVariant = opcion;
  session.step = "QTY";
  await saveSession(env, to, session);

  const precio =
    product.priceMXN !== null ? `\nPrecio: ${formatMXN(product.priceMXN)}` : "";
  return sendButtons(
    env,
    to,
    `*${product.name}* — ${opcion}${precio}\n\n${TEXTOS.pedirCantidad}`,
    [
      { id: "qty-1", title: "1" },
      { id: "qty-2", title: "2" },
      { id: "qty-3", title: "3" },
    ],
    imagenUrl(env.PUBLIC_BASE_URL, product),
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
  if (!qty) return sendText(env, to, TEXTOS.cantidadInvalida);

  if (product.customizable) {
    session.pendingQty = qty;
    session.step = "CUSTOM";
    await saveSession(env, to, session);
    return sendText(
      env,
      to,
      `¡Va! ${qty} × *${product.name}* ✏️\n\n` +
        (product.promptPersonalizacion ?? TEXTOS.pedirPersonalizacion),
    );
  }

  addToCart(session, product.id, product.name, qty, undefined, session.pendingVariant);
  session.pendingVariant = undefined;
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
  if (!input) return sendText(env, to, TEXTOS.personalizacionVacia);

  addToCart(session, product.id, product.name, qty, input, session.pendingVariant);
  session.pendingProductId = undefined;
  session.pendingQty = undefined;
  session.pendingVariant = undefined;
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
    return sendCatalog(env, to, session);
  }
  if (input === "quitar") {
    session.step = "REMOVE";
    await saveSession(env, to, session);
    return preguntarQueQuitar(env, to, session);
  }
  if (input === "finalizar") return finishOrder(env, to, session);
  return askCartNext(env, to, session);
}

function preguntarQueQuitar(env: Env, to: string, session: Session) {
  return sendList(
    env,
    to,
    TEXTOS.quitarPregunta,
    TEXTOS.quitarBoton,
    [
      ...session.cart.map((item, i) => ({
        id: `del-${i}`,
        title: `${item.qty} × ${item.name}`.slice(0, 24),
        description: [item.variant, item.note].filter(Boolean).join(" · ").slice(0, 72),
      })),
      { id: "del-cancelar", title: "No quitar nada" },
    ],
  );
}

async function handleRemove(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  if (input === "del-cancelar") {
    session.step = "CART";
    await saveSession(env, to, session);
    return askCartNext(env, to, session);
  }

  const m = input.match(/^del-(\d+)$/);
  const i = m ? Number(m[1]) : -1;
  if (i < 0 || i >= session.cart.length) return preguntarQueQuitar(env, to, session);

  const [quitado] = session.cart.splice(i, 1);
  session.step = "CART";
  await saveSession(env, to, session);

  await sendText(
    env,
    to,
    TEXTOS.quitarConfirmado.replace("{articulo}", `${quitado.qty} × ${quitado.name}`),
  );

  // Si el pedido quedó vacío, se vuelve al catálogo en vez de mostrar
  // un carrito sin nada.
  if (session.cart.length === 0) {
    session.step = "BROWSING";
    await saveSession(env, to, session);
    return sendCatalog(env, to, session);
  }
  return askCartNext(env, to, session);
}

async function handleDelivery(
  env: Env,
  to: string,
  input: string,
  session: Session,
  location?: Incoming["location"],
): Promise<void> {
  // 1) Llegó la ubicación compartida.
  if (location) {
    session.entrega = {
      tipo: "domicilio",
      lat: location.lat,
      lng: location.lng,
      direccion: location.direccion ?? location.nombre,
    };
    await saveSession(env, to, session);
    await sendText(env, to, TEXTOS.entregaUbicacionOk);
    return finishOrder(env, to, session);
  }

  // 2) Eligió recoger en tienda.
  if (input === "entrega-tienda") {
    session.entrega = { tipo: "tienda" };
    await saveSession(env, to, session);
    await sendText(env, to, TEXTOS.entregaTiendaOk);
    return finishOrder(env, to, session);
  }

  // 3) Eligió domicilio: se le pide la ubicación.
  if (input === "entrega-domicilio") {
    return sendLocationRequest(env, to, TEXTOS.entregaPedirUbicacion);
  }

  // 4) Escribió su dirección a mano en vez de compartir ubicación.
  if (input.length > 8) {
    session.entrega = { tipo: "domicilio", direccion: input };
    await saveSession(env, to, session);
    await sendText(env, to, TEXTOS.entregaUbicacionOk);
    return finishOrder(env, to, session);
  }

  return sendButtons(env, to, TEXTOS.entregaPregunta, [
    { id: "entrega-domicilio", title: TEXTOS.entregaDomicilio },
    { id: "entrega-tienda", title: TEXTOS.entregaTienda },
  ]);
}

/** Elección de método de pago (solo si hay más de una opción disponible). */
async function handlePayment(
  env: Env,
  to: string,
  input: string,
  session: Session,
): Promise<void> {
  if (input === "pago-tarjeta") return cobrarConTarjeta(env, to, session);
  if (input === "pago-transferencia") return cobrarPorTransferencia(env, to, session);
  return preguntarMetodoPago(env, to, session);
}

/**
 * Respuesta del formulario nativo: producto + cantidad + personalización
 * llegan juntos, así que el artículo se agrega en un solo paso.
 */
async function handleFlowReply(
  env: Env,
  to: string,
  datos: Record<string, unknown>,
  session: Session,
): Promise<void> {
  const productId = typeof datos.producto === "string" ? datos.producto : "";
  const product = findProduct(productId);
  if (!product) {
    console.error("Flow devolvió un producto desconocido:", productId);
    await sendText(env, to, TEXTOS.flowError);
    return sendCatalog(env, to, session);
  }

  const qty = parseQty(String(datos.cantidad ?? "")) ?? 1;
  const nota =
    typeof datos.personalizacion === "string" && datos.personalizacion.trim()
      ? datos.personalizacion.trim()
      : undefined;

  // La personalización solo se guarda si el producto la admite: el campo
  // del formulario es único para todos los productos.
  // El formulario no incluye variantes: si el producto las tiene, se
  // preguntan enseguida en el chat.
  if (product.variantes) {
    session.pendingProductId = product.id;
    session.pendingQty = qty;
    session.step = "VARIANT";
    await saveSession(env, to, session);
    return preguntarVariante(env, to, product);
  }

  addToCart(session, product.id, product.name, qty, product.customizable ? nota : undefined);
  session.step = "CART";
  await saveSession(env, to, session);

  // Si escribió personalización en un producto que no la lleva, se avisa
  // en vez de ignorarlo en silencio.
  if (nota && !product.customizable) {
    await sendText(env, to, TEXTOS.flowNotaIgnorada);
  }

  return askCartNext(env, to, session);
}

// ---------- Cierre del pedido ----------

async function finishOrder(env: Env, to: string, session: Session): Promise<void> {
  // Datos de entrega antes del cobro: el envío puede cambiar el total.
  if (SITE.pedirEntrega && !session.entrega) {
    session.step = "DELIVERY";
    await saveSession(env, to, session);
    return sendButtons(env, to, TEXTOS.entregaPregunta, [
      { id: "entrega-domicilio", title: TEXTOS.entregaDomicilio },
      { id: "entrega-tienda", title: TEXTOS.entregaTienda },
    ]);
  }

  const conTarjeta = env.ORDER_MODE === "stripe" && Boolean(env.STRIPE_SECRET_KEY);
  const conTransferencia = Boolean(SITE.transferencia.clabe);
  const cobrable = session.cart.some((i) => i.priceMXN !== null);

  if (!cobrable) return cerrarSinCobro(env, to, session);

  if (conTarjeta && conTransferencia) {
    session.step = "PAYMENT";
    await saveSession(env, to, session);
    return preguntarMetodoPago(env, to, session);
  }
  if (conTarjeta) return cobrarConTarjeta(env, to, session);
  if (conTransferencia) return cobrarPorTransferencia(env, to, session);
  return cerrarSinCobro(env, to, session);
}

function preguntarMetodoPago(env: Env, to: string, session: Session) {
  return sendButtons(env, to, `${cartSummary(session)}\n\n${TEXTOS.elegirMetodoPago}`, [
    { id: "pago-tarjeta", title: TEXTOS.metodoTarjeta },
    { id: "pago-transferencia", title: TEXTOS.metodoTransferencia },
  ]);
}

async function cobrarConTarjeta(env: Env, to: string, session: Session): Promise<void> {
  const folio = nuevoFolio();
  const payable = session.cart.filter((i) => i.priceMXN !== null);
  const link = await createCheckoutLink(env, payable, to, folio);

  if (!link) {
    console.warn("No se pudo generar el link de pago; cerrando sin cobro.");
    return cerrarSinCobro(env, to, session);
  }

  await guardarPedido(env, folio, to, session.cart, "pendiente", session.entrega);
  await sendCtaUrl(
    env,
    to,
    `${cartSummary(session)}\n\n📄 Número de pedido: *${folio}*\n\n${TEXTOS.pagarInstruccion}`,
    TEXTOS.pagarBoton,
    link,
    TEXTOS.pagarPie,
  );
  await notifyBusiness(env, to, session, "pendiente de pago", folio);
  await resetSession(env, to);
}

async function cobrarPorTransferencia(
  env: Env,
  to: string,
  session: Session,
): Promise<void> {
  const folio = nuevoFolio();
  const total = totalPedido(session);
  const { banco, clabe, titular } = SITE.transferencia;

  await guardarPedido(env, folio, to, session.cart, "pendiente", session.entrega);
  await sendText(
    env,
    to,
    `${cartSummary(session)}\n\n📄 Número de pedido: *${folio}*\n\n` +
      `🏦 *Datos para tu transferencia*\n` +
      `Banco: ${banco}\n` +
      `CLABE: ${clabe}\n` +
      (titular ? `A nombre de: ${titular}\n` : "") +
      `Monto: *${formatMXN(total)}*\n` +
      `Concepto: *${folio}*\n\n` +
      `Cuando hagas la transferencia, mándanos el comprobante por aquí y ` +
      `confirmamos tu pedido. 🧡`,
  );
  await notifyBusiness(env, to, session, "pendiente de pago", folio);
  await resetSession(env, to);
}

async function cerrarSinCobro(env: Env, to: string, session: Session): Promise<void> {
  const folio = nuevoFolio();
  await guardarPedido(env, folio, to, session.cart, "cotizacion", session.entrega);
  await sendText(
    env,
    to,
    `${cartSummary(session)}\n\n📄 Número de pedido: *${folio}*\n\n${TEXTOS.pedidoRecibido}`,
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
  variant?: string,
): void {
  const product = findProduct(productId);
  // Dos personalizaciones o dos sabores distintos del mismo producto son
  // líneas separadas del pedido.
  const existing = session.cart.find(
    (i) => i.productId === productId && i.note === note && i.variant === variant,
  );
  if (existing) existing.qty += qty;
  else
    session.cart.push({
      productId,
      name,
      priceMXN: product?.priceMXN ?? null,
      qty,
      note,
      variant,
    });
}

function askCartNext(env: Env, to: string, session: Session) {
  const botones: { id: string; title: string }[] = [
    { id: "agregar-mas", title: TEXTOS.carritoAgregar },
    { id: "finalizar", title: TEXTOS.carritoFinalizar },
  ];
  // El botón de quitar solo aparece si hay algo que quitar.
  if (session.cart.length > 0) {
    botones.splice(1, 0, { id: "quitar", title: TEXTOS.carritoQuitar });
  }
  return sendButtons(
    env,
    to,
    `${cartSummary(session)}\n\n${TEXTOS.carritoPregunta}`,
    botones,
  );
}

function totalPedido(session: Session): number {
  return session.cart.reduce((suma, i) => suma + (i.priceMXN ?? 0) * i.qty, 0);
}

function cartSummary(session: Session): string {
  const lines = session.cart.map((i) => {
    const precio = i.priceMXN !== null ? ` — ${formatMXN(i.qty * i.priceMXN)}` : "";
    const sabor = i.variant ? ` (${i.variant})` : "";
    const nota = i.note ? `\n   ✏️ "${i.note}"` : "";
    return `• ${i.qty} × ${i.name}${sabor}${precio}${nota}`;
  });
  const total = totalPedido(session);
  const pie =
    total > 0 ? `\n\n*Total: ${formatMXN(total)}* _(precios de demostración)_` : "";
  return `🛒 *Tu pedido:*\n${lines.join("\n")}${pie}${textoEntrega(session)}`;
}

/** Línea de entrega para los resúmenes. Vacía si aún no se eligió. */
export function textoEntrega(session: Session): string {
  const e = session.entrega;
  if (!e) return "";
  if (e.tipo === "tienda") return "\n\n🏪 Recoge en tienda";
  const detalle = e.direccion ? `\n   ${e.direccion}` : "";
  const mapa =
    e.lat !== undefined && e.lng !== undefined
      ? `\n   https://maps.google.com/?q=${e.lat},${e.lng}`
      : "";
  return `\n\n🛵 Entrega a domicilio${detalle}${mapa}`;
}

function parseQty(input: string): number | null {
  const m = input.match(/^qty-(\d+)$/) ?? input.match(/^(\d{1,3})$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 999 ? n : null;
}
