// Identidad y textos del negocio.
// ============================================================
// AL ADAPTAR EL SISTEMA A UN CLIENTE NUEVO, SOLO SE TOCAN
// DOS ARCHIVOS: este y src/catalog.ts. Más las variables de
// wrangler.jsonc. Nada de lógica.
// ============================================================

export const SITE = {
  nombre: "Japi",
  nombreLargo: "Japi — Obleas y dulces tradicionales",
  color: "#e07a3f",
  prefijoPedido: "JP", // números de pedido: JP-4K7M2X

  // Horas de inactividad antes de recordarle al cliente que dejó un pedido
  // a medias. Debe ser menor que 24: pasadas 24 h, Meta ya no permite
  // escribirle sin una plantilla aprobada.
  horasRecordatorio: 3,

  // Zona horaria IANA para el horario de atención.
  zonaHoraria: "America/Mexico_City",

  // Horario de atención. 0 = domingo … 6 = sábado.
  // Un día ausente = cerrado. Formato de 24 h.
  horario: {
    1: { abre: "09:00", cierra: "18:00" },
    2: { abre: "09:00", cierra: "18:00" },
    3: { abre: "09:00", cierra: "18:00" },
    4: { abre: "09:00", cierra: "18:00" },
    5: { abre: "09:00", cierra: "18:00" },
    6: { abre: "10:00", cierra: "14:00" },
  } as Record<number, { abre: string; cierra: string } | undefined>,

  // Pedir datos de entrega antes de cobrar. Ponlo en false para negocios
  // que no entregan a domicilio.
  pedirEntrega: true,

  // Datos para pago por transferencia (los llena el cliente).
  // Si banco/clabe están vacíos, el bot no ofrece esta opción.
  transferencia: {
    banco: "BBVA",
    clabe: "012320001234567890",
    titular: "Japi Obleas y Dulces",
  },
} as const;

// ---------- Textos de la conversación ----------
// Cambiar aquí la voz de la marca. {folio}, {pedido}, {monto} se sustituyen.

export const TEXTOS = {
  bienvenida:
    "¡Hola! 🧡 Bienvenido a *Japi — Obleas y dulces tradicionales*.\n\n" +
    "Obleas personalizadas, gomitas, churritos, galletas y cajas de regalo, " +
    "hechos de manera artesanal. *Díselo con obleas* ✨ #diloconobleas\n\n" +
    "¿Qué te gustaría hacer?",

  menuVerCatalogo: "Ver catálogo",
  menuHablar: "Hablar con Japi",

  // Textos del formulario nativo (WhatsApp Flows)
  flowEncabezado: "Catálogo Japi",
  flowCuerpo:
    "Elige tu producto, la cantidad y tu personalización en un solo paso 🍬",
  flowBoton: "Armar pedido",
  // Mensajes que el bot no puede procesar
  noSoportadoAudio:
    "Por ahora no puedo escuchar audios 🙈 Escríbeme tu mensaje o usa los " +
    "botones y con gusto te ayudo.",
  noSoportadoImagen:
    "Por ahora no puedo ver imágenes 🙈 Si es una referencia para tu " +
    "personalización, elige *Hablar con Japi* y mándasela al equipo.",
  noSoportadoGenerico:
    "No puedo abrir ese tipo de mensaje 🙈 Escríbeme o usa los botones.",

  // El cliente tocó un botón de un mensaje viejo (un pedido ya cerrado).
  botonExpirado:
    "Ese botón es de un pedido anterior y ya no está disponible ⏳\n\n" +
    "¿Empezamos uno nuevo?",

  // Versión con IA
  iaEntendido: "Entendí esto de tu mensaje 👇",
  iaParcial:
    "Agregué lo que estaba completo a tu pedido 🙂 Me falta un dato para el resto:",
  iaPregunta:
    "Esa es una buena pregunta 🤔 Mejor te atiende una persona del equipo: " +
    "toca *Hablar con Japi* y con gusto te responden.",

  noEntendi:
    "No entendí esa opción 😅 ¿Qué te gustaría hacer?",

  flowError:
    "Hubo un problema al leer tu selección 😅 Intenta de nuevo, por favor.",
  flowNotaIgnorada:
    "Nota: ese producto no lleva personalización, así que no la incluimos. " +
    "Si quieres algo personalizado, elige *Obleas personalizadas* o una caja de regalo 🧡",

  catalogoEncabezado:
    "Este es nuestro catálogo 🍬 Elige un producto para agregarlo a tu pedido:",
  catalogoBoton: "Ver productos",
  catalogoNotaPrecios: "\n\n_Precios de demostración._",

  pedirVariante: "Elige el {etiqueta} que quieres:",

  carritoQuitar: "Quitar algo",
  quitarPregunta: "¿Qué quieres quitar de tu pedido?",
  quitarBoton: "Ver mi pedido",
  quitarConfirmado: "Listo, quité *{articulo}* de tu pedido. 👍",

  pedirCantidad: "¿Cuántos quieres? Toca una opción o escribe el número.",
  cantidadInvalida: "No entendí la cantidad 😅 Escribe solo el número, por ejemplo: 2",

  pedirPersonalizacion:
    "Cuéntanos la personalización: ¿qué mensaje o nombre quieres, y para qué " +
    "ocasión es? (cumpleaños, boda, graduación...)",
  personalizacionVacia:
    "Escríbenos el mensaje o nombre para tu personalización, por favor ✏️",

  carritoPregunta: "¿Agregamos algo más?",
  carritoAgregar: "Agregar más",
  carritoFinalizar: "Finalizar pedido",

  pagarInstruccion: "Toca el botón para pagar de forma segura.",
  pagarBoton: "Pagar ahora",
  pagarPie: "Pago procesado por Stripe",

  entregaPregunta: "¿Cómo quieres recibir tu pedido?",
  entregaDomicilio: "A domicilio",
  entregaTienda: "Recojo yo",
  entregaPedirUbicacion:
    "Perfecto 📍 Comparte tu ubicación para calcular el envío.\n\n" +
    "Toca el botón de abajo (o escribe tu dirección si prefieres).",
  entregaUbicacionOk: "¡Gracias! Ya tenemos tu ubicación 📍",
  entregaTiendaOk: "¡Va! Tu pedido estará listo para recoger 🏪",

  elegirMetodoPago: "¿Cómo prefieres pagar?",
  metodoTarjeta: "Tarjeta",
  metodoTransferencia: "Transferencia",

  pedidoRecibido:
    "✅ *¡Pedido recibido!* El equipo de Japi te confirmará por este mismo " +
    "chat la entrega y la forma de pago.\n\nGracias por tu pedido 🧡 #pontejapi",

  pagoConfirmado:
    "Ya estamos preparando tu pedido. Te avisamos por aquí cuando esté listo.\n\n" +
    "Gracias por tu compra 🧡 #pontejapi",

  atencionHumana:
    "¡Claro! Cuéntanos qué necesitas y el equipo de Japi te responde en breve " +
    "por este mismo chat. 💬\n\nEscribe *menú* cuando quieras volver al catálogo.",
  atencionHumanaDerivada:
    "¡Claro! 💬 Toca el botón y te atiende una persona del equipo de Japi.\n\n" +
    "Escribe *menú* aquí cuando quieras volver al catálogo.",
  atencionHumanaBoton: "Escribir a Japi",
  atencionHumanaSaludo:
    "¡Hola Japi! Vengo del catálogo de WhatsApp y quiero preguntarles algo:",

  recordatorioPedido:
    "¡Hola! 👋 Vimos que dejaste un pedido a medias en Japi.\n\n" +
    "Sigue guardado: escribe *menú* para retomarlo cuando quieras 🧡",

  catalogoConPedido:
    "Tu pedido sigue guardado ({articulos}). Elige otro producto para agregarlo:",

  fueraDeHorario:
    "🌙 Ahora mismo estamos fuera de horario, pero puedes dejar tu pedido aquí " +
    "y lo atendemos en cuanto abramos.",
} as const;
