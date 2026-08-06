// ============================================================
// ⚠️ PRECIOS DE DEMOSTRACIÓN — NO SON PRECIOS REALES DE JAPI.
// El sitio de Japi no publica precios (todo es "cotiza por WhatsApp").
// Estos montos son inventados y redondeados a propósito, para que el
// circuito de cobro funcione de punta a punta en la demo. El bot los
// anuncia como de demostración en el chat.
// Al vender el sistema, se reemplazan por los del cliente real.
//
// Para volver a "precio a consultar" en cualquier producto: poner
// priceMXN en null. El bot lo maneja solo (lo omite del cobro y lo
// muestra como cotización).
// ============================================================
// Catálogo derivado de src/lib/products.ts del sitio de Japi
// (mismos productos y descripciones). Decisiones aplicadas:
// - Las 3 tarjetas de "Obleas personalizadas" del sitio son una
//   sola oferta (mismo waLabel) → aquí es UNA fila.
// - Precios: ver la advertencia de arriba.
// - shortName: la lista de WhatsApp corta títulos a 24 caracteres,
//   por eso algunos nombres largos tienen versión corta. El nombre
//   completo se usa en el resumen del pedido.
// ============================================================

export interface Product {
  id: string;
  name: string; // nombre completo (resumen del pedido)
  shortName: string; // ≤ 24 caracteres (fila de la lista)
  description: string; // ≤ 72 caracteres (fila de la lista)
  priceMXN: number | null; // null = precio a cotizar
  customizable: boolean; // true → el bot pide el texto/ocasión
  // Archivo en public/products/ (JPEG o PNG: WhatsApp no acepta WebP).
  // Si se omite, el producto se muestra sin foto — no se inventa ninguna.
  imagen?: string;

  // Variantes que el cliente debe elegir (p. ej. sabor). Cada unidad del
  // producto es de una sola variante: 2 bolsas de sabores distintos son
  // dos líneas del pedido.
  variantes?: {
    etiqueta: string; // "Sabor", "Color"…
    opciones: string[];
  };

  // Pregunta de personalización propia del producto. Si se omite, se usa
  // la genérica de TEXTOS.pedirPersonalizacion (mensaje + ocasión).
  promptPersonalizacion?: string;
}

export const CATALOG: Product[] = [
  {
    id: "obleas-personalizadas",
    name: "Obleas personalizadas",
    shortName: "Obleas personalizadas",
    description: "Díselo con obleas: personalizamos cada una con tu mensaje.",
    priceMXN: 180,
    customizable: true,
    imagen: "obleas-personalizadas.jpg",
  },
  {
    id: "gomitas-de-sabores",
    name: "Gomitas de sabores",
    shortName: "Gomitas de sabores",
    description: "Toronja, guanábana, maracuyá, rompope, animalitos y más.",
    priceMXN: 65,
    customizable: false,
    imagen: "gomitas-de-sabores.jpg",
    variantes: {
      etiqueta: "Sabor",
      opciones: [
        "Toronja",
        "Guanábana",
        "Maracuyá",
        "Menta-limón",
        "Rompope",
        "Animalitos",
        "Tiburones",
      ],
    },
  },
  {
    id: "churritos-de-sabores",
    name: "Churritos de sabores",
    shortName: "Churritos de sabores",
    description: "Sal y limón, nopal, quesito, chipotle y habanero.",
    priceMXN: 55,
    customizable: false,
    imagen: "churritos-de-sabores.jpg",
    // Una bolsa = un sabor.
    variantes: {
      etiqueta: "Sabor",
      opciones: ["Sal y limón", "Nopal", "Quesito", "Chipotle", "Habanero"],
    },
  },
  {
    id: "galletas-de-chocolate",
    name: "Galletas con chispas de chocolate",
    shortName: "Galletas de chocolate",
    description: "Galletas artesanales cubiertas de chispas de chocolate.",
    priceMXN: 75,
    customizable: false,
    imagen: "galletas-de-chocolate.jpg",
  },
  {
    id: "canasta-de-regalo",
    name: "Canasta de regalo",
    shortName: "Canasta de regalo",
    description: "Surtido de dulces artesanales con oblea personalizada.",
    priceMXN: 450,
    customizable: true,
    imagen: "canasta-de-regalo.jpg",
  },
  {
    id: "caja-de-regalo",
    name: "Caja de regalo",
    shortName: "Caja de regalo",
    description: "Caja temática con surtido de dulces y obleas personalizadas.",
    priceMXN: 380,
    customizable: true,
    imagen: "caja-de-regalo.jpg",
  },
  {
    id: "lata-de-regalo",
    name: "Lata de regalo",
    shortName: "Lata de regalo",
    description: "Lata temática con surtido de dulces y obleas personalizadas.",
    priceMXN: 320,
    customizable: true,
    // ⚠️ Foto prestada de la lata navideña del sitio, recortada para quitar
    // la tapa. Aun así se ven motivos de Navidad (Santas en el borde, oblea
    // de "Felices fiestas"). Reemplazar en cuanto haya foto propia.
    imagen: "lata-de-regalo.jpg",
  },
  {
    id: "temporada-fiestas-patrias",
    name: "Obleas Fiestas patrias",
    shortName: "Obleas Fiestas patrias",
    description: "Obleas artesanales con orilla de amaranto.",
    priceMXN: 150,
    customizable: false,
    imagen: "temporada-fiestas-patrias.jpg",
  },
  {
    id: "obleas-temporada-de-muertos",
    name: "Obleas de Día de Muertos",
    shortName: "Obleas Día de Muertos",
    description: "Decoradas de Día de Muertos, personalizables con nombre.",
    priceMXN: 160,
    customizable: true,
    // Estas llevan nombre, no mensaje de ocasión.
    promptPersonalizacion:
      "¿Qué nombre quieres en tus obleas? ✏️ (por ejemplo, el de la persona que recuerdas)",
    imagen: "obleas-temporada-de-muertos.jpg",
  },
  {
    id: "obleas-temporada-halloween",
    name: "Obleas de Halloween",
    shortName: "Obleas de Halloween",
    description: "Obleas de chocolate decoradas con telaraña, edición Halloween.",
    priceMXN: 150,
    customizable: false,
    imagen: "obleas-temporada-halloween.jpg",
  },
];

/** URL pública de la foto, o null si el producto no tiene. */
export function imagenUrl(base: string | undefined, p: Product): string | null {
  if (!p.imagen || !base) return null;
  return `${base.replace(/\/$/, "")}/products/${p.imagen}`;
}

export function findProduct(id: string): Product | undefined {
  return CATALOG.find((p) => p.id === id);
}

export function formatMXN(amount: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
  }).format(amount);
}
