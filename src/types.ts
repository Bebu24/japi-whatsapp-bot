// Tipos compartidos de todo el bot.

export interface Env {
  SESSIONS: KVNamespace;

  // Variables tipo "Text" en el dashboard
  PHONE_NUMBER_ID: string;
  ORDER_MODE: "stripe" | "whatsapp"; // Japi hoy: "whatsapp" (sin precios no hay cobro)

  // Secretos tipo "Secret" en el dashboard
  WHATSAPP_TOKEN: string;
  VERIFY_TOKEN: string;
  STRIPE_SECRET_KEY?: string; // reservado para clientes CON precios
}

export type Step =
  | "MENU" // vio el menú principal
  | "BROWSING" // vio la lista del catálogo
  | "QTY" // eligió producto, falta cantidad
  | "CUSTOM" // producto personalizable: falta el texto/ocasión
  | "CART"; // tiene pedido, decide agregar más o finalizar

export interface CartItem {
  productId: string;
  name: string;
  priceMXN: number | null; // null = a cotizar (todo Japi hoy)
  qty: number;
  note?: string; // personalización: mensaje/nombre/ocasión
}

export interface Session {
  step: Step;
  pendingProductId?: string;
  pendingQty?: number; // cantidad ya elegida, esperando personalización
  cart: CartItem[];
  updatedAt: number;
}

export const EMPTY_SESSION: Session = {
  step: "MENU",
  cart: [],
  updatedAt: 0,
};
