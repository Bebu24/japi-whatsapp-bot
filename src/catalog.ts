// Precios de demostración: Japi no publica los suyos.
// priceMXN: null = precio a cotizar.

export interface Product {
  id: string;
  name: string;
  shortName: string; // máx. 24 caracteres (límite de WhatsApp)
  description: string; // máx. 72 caracteres
  priceMXN: number | null; // null = a cotizar
  customizable: boolean;
  // JPEG o PNG en public/products/; WhatsApp no acepta WebP.
  imagen?: string;

  // Cada unidad es de una sola variante: dos sabores son dos líneas del pedido.
  variantes?: {
    etiqueta: string;
    opciones: string[];
  };

  // Si se omite, se usa TEXTOS.pedirPersonalizacion.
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
    // Foto temporal: es la lata navideña recortada.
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
