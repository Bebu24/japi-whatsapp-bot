// ============================================================
// Catálogo REAL de Japi — derivado de src/lib/products.ts del
// sitio (misma fuente de verdad). Decisiones aplicadas:
// - Las 3 tarjetas de "Obleas personalizadas" del sitio son una
//   sola oferta (mismo waLabel) → aquí es UNA fila.
// - Sin precios: todos los priceMXN del sitio son null; el bot
//   arma el pedido y Japi cotiza por el chat.
// - shortName: la lista de WhatsApp corta títulos a 24 caracteres,
//   por eso algunos nombres largos tienen versión corta. El nombre
//   completo se usa en el resumen del pedido.
// ============================================================

export interface Product {
  id: string;
  name: string; // nombre completo (resumen del pedido)
  shortName: string; // ≤ 24 caracteres (fila de la lista)
  description: string; // ≤ 72 caracteres (fila de la lista)
  priceMXN: number | null; // null = precio a cotizar (todo Japi hoy)
  customizable: boolean; // true → el bot pide el texto/ocasión
}

export const CATALOG: Product[] = [
  {
    id: "obleas-personalizadas",
    name: "Obleas personalizadas",
    shortName: "Obleas personalizadas",
    description: "Díselo con obleas: personalizamos cada una con tu mensaje.",
    priceMXN: null,
    customizable: true,
  },
  {
    id: "gomitas-de-sabores",
    name: "Gomitas de sabores",
    shortName: "Gomitas de sabores",
    description: "Toronja, guanábana, maracuyá, menta-limón, rompope y más.",
    priceMXN: null,
    customizable: false,
  },
  {
    id: "churritos-de-sabores",
    name: "Churritos de sabores",
    shortName: "Churritos de sabores",
    description: "Sal y limón, nopal, quesito, chipotle y habanero.",
    priceMXN: null,
    customizable: false,
  },
  {
    id: "galletas-de-chocolate",
    name: "Galletas con chispas de chocolate",
    shortName: "Galletas de chocolate",
    description: "Galletas artesanales cubiertas de chispas de chocolate.",
    priceMXN: null,
    customizable: false,
  },
  {
    id: "canasta-de-regalo",
    name: "Canasta de regalo",
    shortName: "Canasta de regalo",
    description: "Surtido de dulces artesanales con oblea personalizada.",
    priceMXN: null,
    customizable: true,
  },
  {
    id: "caja-de-regalo",
    name: "Caja de regalo",
    shortName: "Caja de regalo",
    description: "Caja temática con surtido de dulces y obleas personalizadas.",
    priceMXN: null,
    customizable: true,
  },
  {
    id: "lata-de-regalo",
    name: "Lata de regalo",
    shortName: "Lata de regalo",
    description: "Lata temática con surtido de dulces y obleas personalizadas.",
    priceMXN: null,
    customizable: true,
  },
  {
    id: "temporada-fiestas-patrias",
    name: "Obleas Fiestas patrias",
    shortName: "Obleas Fiestas patrias",
    description: "Obleas artesanales con orilla de amaranto.",
    priceMXN: null,
    customizable: false,
  },
  {
    id: "obleas-temporada-de-muertos",
    name: "Obleas de Día de Muertos",
    shortName: "Obleas Día de Muertos",
    description: "Decoradas de Día de Muertos, personalizables con nombre.",
    priceMXN: null,
    customizable: true,
  },
  {
    id: "obleas-temporada-halloween",
    name: "Obleas de Halloween",
    shortName: "Obleas de Halloween",
    description: "Obleas de chocolate decoradas con telaraña, edición Halloween.",
    priceMXN: null,
    customizable: false,
  },
];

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
