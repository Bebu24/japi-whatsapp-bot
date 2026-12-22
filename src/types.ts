import type { Conversation } from "./conversation";

export interface Env {
  CONVERSATIONS: DurableObjectNamespace<Conversation>;

  AI?: Ai;

  // Opcional: sin D1 no se guarda historial.
  DB?: D1Database;

  PHONE_NUMBER_ID: string;

  // "true" = entiende texto libre; si no, solo botones y listas.
  AI_ENABLED?: string;

  // Vacío = modelo por defecto de ai.ts.
  AI_MODEL?: string;
  ORDER_MODE: "stripe" | "whatsapp"; // "stripe" o "whatsapp"

  // Sin barra final.
  PUBLIC_BASE_URL?: string;

  // Vacío = lista interactiva en vez de formulario.
  FLOW_ID?: string;
  FLOW_MODE?: "draft" | "published"; // "draft" para probar sin publicar

  // Vacío si el equipo contesta en el mismo número del bot.
  HUMAN_WHATSAPP?: string;

  // Recibe el aviso de cada pedido. Formato 52XXXXXXXXXX.
  BUSINESS_WHATSAPP?: string;

  // Vacío = aviso como texto libre.
  NOTIFY_TEMPLATE_NAME?: string;
  NOTIFY_TEMPLATE_LANG?: string; // por defecto "es_MX"

  WHATSAPP_TOKEN: string;
  VERIFY_TOKEN: string;
  STRIPE_SECRET_KEY?: string; // clave sk_test_... / sk_live_...
  STRIPE_WEBHOOK_SECRET?: string; // secreto de firma (whsec_...) del webhook

  // Sin ambos, /pedidos no existe.
  ADMIN_USER?: string;
  ADMIN_PASSWORD?: string;
}

export type Step =
  | "MENU"
  | "BROWSING"
  | "QTY" // falta la cantidad
  | "CUSTOM" // falta la personalización
  | "CART" // agregar más o finalizar
  | "VARIANT" // eligiendo variante
  | "REMOVE" // eligiendo qué quitar
  | "DELIVERY" // eligiendo entrega
  | "PAYMENT" // eligiendo método de pago
  | "HUMAN"; // atiende una persona; el bot no contesta

export interface CartItem {
  productId: string;
  name: string;
  priceMXN: number | null; // null = a cotizar
  qty: number;
  note?: string; // personalización: mensaje/nombre/ocasión
  variant?: string; // sabor u otra variante elegida
}

export interface Entrega {
  tipo: "domicilio" | "tienda";
  lat?: number;
  lng?: number;
  direccion?: string;
}

export interface Session {
  step: Step;
  pendingProductId?: string;
  pendingQty?: number;
  pendingVariant?: string;
  cart: CartItem[];
  entrega?: Entrega;
  updatedAt: number;
}
