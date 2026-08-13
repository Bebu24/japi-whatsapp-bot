// Tipos compartidos de todo el bot.

import type { Conversation } from "./conversation";

export interface Env {
  // Durable Object: una instancia de conversación por número de teléfono.
  CONVERSATIONS: DurableObjectNamespace<Conversation>;

  // Modelo de lenguaje de Cloudflare. Solo se usa si AI_ENABLED === "true".
  AI?: Ai;

  // Base D1 con el registro de pedidos. OPCIONAL: si no está configurada,
  // el bot funciona igual pero no guarda historial.
  DB?: D1Database;

  // Variables tipo "Text" (definidas en wrangler.jsonc)
  PHONE_NUMBER_ID: string;

  // "true" = el bot entiende mensajes escritos en lenguaje natural.
  // Cualquier otro valor = comportamiento clásico, solo botones y listas.
  // Es el interruptor entre las dos versiones del bot.
  AI_ENABLED?: string;

  // Modelo de Workers AI. Vacío = el predeterminado de src/ai.ts.
  // Se cambia aquí si Cloudflare depreca el que estemos usando.
  AI_MODEL?: string;
  ORDER_MODE: "stripe" | "whatsapp"; // "stripe" = cierra con link de pago

  // URL pública del Worker (sin barra final). A ella regresa el cliente
  // después de pagar: PUBLIC_BASE_URL/gracias o /cancelado.
  PUBLIC_BASE_URL?: string;

  // ID del Flow publicado en el panel de Meta. Si está vacío, el bot usa
  // la lista interactiva de siempre (funciona igual, con más mensajes).
  FLOW_ID?: string;
  FLOW_MODE?: "draft" | "published"; // "draft" para probar sin publicar

  // Número humano al que se deriva "Hablar con [negocio]" (52XXXXXXXXXX).
  // Necesario mientras el bot viva en un número dedicado: el dueño no puede
  // usar la app en el número del bot, así que el cliente se cambia de chat.
  // Con COEXISTENCIA esto se deja vacío: el dueño contesta desde la app en
  // el mismo número y el bot solo se calla.
  HUMAN_WHATSAPP?: string;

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

  // Acceso al panel de pedidos en /pedidos. Sin ambos, la ruta se apaga.
  ADMIN_USER?: string;
  ADMIN_PASSWORD?: string;
}

export type Step =
  | "MENU" // vio el menú principal
  | "BROWSING" // vio la lista del catálogo
  | "QTY" // eligió producto, falta cantidad
  | "CUSTOM" // producto personalizable: falta el texto/ocasión
  | "CART" // tiene pedido, decide agregar más o finalizar
  | "VARIANT" // eligiendo sabor/variante
  | "REMOVE" // eligiendo qué quitar del pedido
  | "DELIVERY" // eligiendo entrega y compartiendo ubicación
  | "PAYMENT" // eligiendo método de pago
  | "HUMAN"; // pidió hablar con una persona: el bot se calla

export interface CartItem {
  productId: string;
  name: string;
  priceMXN: number | null; // null = a cotizar (todo Japi hoy)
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
