// La memoria del bot, una instancia por número de teléfono.
//
// Por qué un Durable Object y no KV: KV es "eventualmente consistente" —
// guarda rápido pero las lecturas pueden devolver el valor anterior hasta
// por 60 segundos. En una conversación eso significa que el bot lee el paso
// viejo y repite el menú. Un Durable Object es una instancia única por
// cliente: lo que escribe, lo lee de inmediato, siempre.

import { DurableObject } from "cloudflare:workers";
import type { Session } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export class Conversation extends DurableObject {
  /** Devuelve el estado actual, o uno limpio si no hay nada guardado. */
  async load(): Promise<Session> {
    const saved = await this.ctx.storage.get<Session>("session");
    return saved ?? { step: "MENU", cart: [], updatedAt: 0 };
  }

  /** Guarda el estado y programa el borrado automático en 24 h. */
  async store(session: Session): Promise<void> {
    session.updatedAt = Date.now();
    await this.ctx.storage.put("session", session);
    // Si el cliente abandona la conversación a medias, al día siguiente
    // empieza limpio en vez de retomar un carrito viejo.
    await this.ctx.storage.setAlarm(Date.now() + DAY_MS);
  }

  /** Borra todo (al finalizar un pedido o al escribir "menú"). */
  async clear(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  /** Lo ejecuta Cloudflare cuando se cumple la alarma de 24 h. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
