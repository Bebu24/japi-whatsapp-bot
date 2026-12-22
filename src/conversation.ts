// Estado de cada conversación, una instancia por teléfono.
// Durable Object y no KV: KV puede devolver el valor anterior hasta por 60 s
// y el bot repetía el menú.

import { DurableObject } from "cloudflare:workers";
import { SITE, TEXTOS } from "./site";
import type { Env, Session } from "./types";
import { sendText } from "./whatsapp";

const HORA_MS = 60 * 60 * 1000;

export class Conversation extends DurableObject<Env> {
  /**
   * Meta reintenta los webhooks. Sin este filtro, un "Finalizar pedido" repetido
   * crearía dos pedidos. Devuelve true si ya se procesó.
   */
  async yaProcesado(messageId: string): Promise<boolean> {
    const vistos = (await this.ctx.storage.get<string[]>("vistos")) ?? [];
    if (vistos.includes(messageId)) return true;
    vistos.push(messageId);
    await this.ctx.storage.put("vistos", vistos.slice(-30));
    return false;
  }

  async load(): Promise<Session> {
    const saved = await this.ctx.storage.get<Session>("session");
    return saved ?? { step: "MENU", cart: [], updatedAt: 0 };
  }

  /** Cada mensaje reinicia la alarma. */
  async store(session: Session, phone: string): Promise<void> {
    session.updatedAt = Date.now();
    await this.ctx.storage.put("session", session);
    await this.ctx.storage.put("phone", phone);
    await this.ctx.storage.delete("recordado");
    await this.ctx.storage.setAlarm(Date.now() + SITE.horasRecordatorio * HORA_MS);
  }

  async clear(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  /** Primera alarma: recordatorio si quedó un pedido a medias. Segunda: borrar la sesión. */
  async alarm(): Promise<void> {
    const session = await this.ctx.storage.get<Session>("session");
    const phone = await this.ctx.storage.get<string>("phone");
    const yaRecordado = await this.ctx.storage.get<boolean>("recordado");

    const hayPedido = Boolean(session?.cart.length);

    if (hayPedido && phone && !yaRecordado) {
      try {
        await sendText(this.env, phone, TEXTOS.recordatorioPedido);
        await this.ctx.storage.put("recordado", true);
      } catch (err) {
        console.error("no se pudo enviar el recordatorio", err);
      }
      // Se deja el resto de la ventana de 24 h para que responda.
      await this.ctx.storage.setAlarm(
        Date.now() + (24 - SITE.horasRecordatorio) * HORA_MS,
      );
      return;
    }

    await this.ctx.storage.deleteAll();
  }
}
