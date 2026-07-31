// Tipos compartidos de todo el bot.

import type { Conversation } from "./conversation";

export interface Env {
  // Durable Object: una instancia de conversación por número de teléfono.
  CONVERSATIONS: DurableObjectNamespace<Conversation>;

  // Variables tipo "Text" (definidas en wrangler.jsonc)
  PHONE_NUMBER_ID: string;
  ORDER_MODE: "stripe" | "whatsapp"; // "stripe" = cierra con link de pago

  // URL pública del Worker (sin barra final). A ella regresa el cliente
  // después de pagar: PUBLIC_BASE_URL/gracias o /cancelado.
  PUBLIC_BASE_URL?: string;

  // Número que recibe el aviso de cada pedido nuevo (el del negocio).
  // En la demo: TU número, nunca el de Japi. Formato 52XXXXXXXXXX.
  // Si se deja vacío, el bot simplemente no avisa a nadie.
  BUSINESS_WHATSAPP?: string;

  // Plantilla aprobada por Meta para el aviso (ver README).
  // Si no está definida, el aviso se manda como texto libre, que solo
  // funciona si el negocio escribió al bot en las últimas 24 h.
  NOTIFY_TEMPLATE_NAME?: string;
  NOTIFY_TEMPLATE_LANG?: string; // por defecto "es_MX"

  // Secretos tipo "Secret" en el dashboard
  WHATSAPP_TOKEN: string;
  VERIFY_TOKEN: string;
  STRIPE_SECRET_KEY?: string; // clave sk_test_... / sk_live_...
  STRIPE_WEBHOOK_SECRET?: string; // secreto de firma (whsec_...) del webhook
}

export type Step =
  | "MENU" // vio el menú principal
  | "BROWSING" // vio la lista del catálogo
  | "QTY" // eligió producto, falta cantidad
  | "CUSTOM" // producto personalizable: falta el texto/ocasión
  | "CART" // tiene pedido, decide agregar más o finalizar
  | "HUMAN"; // pidió hablar con una persona: el bot se calla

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
  pendingQty?: number;
  cart: CartItem[];
  updatedAt: number;
}
