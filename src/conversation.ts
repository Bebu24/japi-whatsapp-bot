// La memoria del bot, una instancia por número de teléfono.
//
// Por qué un Durable Object y no KV: KV es "eventualmente consistente" —
// guarda rápido pero las lecturas pueden devolver el valor anterior hasta
// por 60 segundos. En una conversación eso significa que el bot lee el paso
// viejo y repite el menú. Un Durable Object es una instancia única por
// cliente: lo que escribe, lo lee de inmediato, siempre.
//
// También se encarga del pedido abandonado: si el cliente deja artículos
// sin finalizar, le escribe un recordatorio y, si no vuelve, limpia todo.

import { DurableObject } from "cloudflare:workers";
import { SITE, TEXTOS } from "./site";
import type { Env, Session } from "./types";
import { sendText } from "./whatsapp";

const HORA_MS = 60 * 60 * 1000;

export class Conversation extends DurableObject<Env> {
  /**
   * ¿Ya procesamos este mensaje? Meta reintenta la entrega de un webhook
   * hasta por 7 días si no recibe un 200, y los reintentos llegan a todas
   * las apps suscritas — o sea, pueden llegar duplicados. Sin este filtro,
   * un "Finalizar pedido" repetido generaría dos pedidos y dos cobros.
   *
   * Devuelve true si es repetido (hay que ignorarlo).
   */
  async yaProcesado(messageId: string): Promise<boolean> {
    const vistos = (await this.ctx.storage.get<string[]>("vistos")) ?? [];
    if (vistos.includes(messageId)) return true;
    // Se conservan los últimos 30: suficiente para cubrir los reintentos
    // sin que la lista crezca sin control.
    vistos.push(messageId);
    await this.ctx.storage.put("vistos", vistos.slice(-30));
    return false;
  }

  async load(): Promise<Session> {
    const saved = await this.ctx.storage.get<Session>("session");
    return saved ?? { step: "MENU", cart: [], updatedAt: 0 };
  }

  /**
   * Guarda el estado y programa la alarma.
   * Cada mensaje del cliente reprograma el reloj desde cero.
   */
  async store(session: Session, phone: string): Promise<void> {
    session.updatedAt = Date.now();
    await this.ctx.storage.put("session", session);
    await this.ctx.storage.put("phone", phone);
    // El recordatorio ya no aplica: el cliente sigue activo.
    await this.ctx.storage.delete("recordado");
    await this.ctx.storage.setAlarm(Date.now() + SITE.horasRecordatorio * HORA_MS);
  }

  async clear(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  /**
   * La ejecuta Cloudflare al cumplirse la alarma.
   * Primera vez: recordatorio si quedó pedido a medias.
   * Segunda: borrar la sesión.
   */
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
      // Se le da al cliente el resto de la ventana de 24 h para volver.
      await this.ctx.storage.setAlarm(
        Date.now() + (24 - SITE.horasRecordatorio) * HORA_MS,
      );
      return;
    }

    // Sin pedido pendiente, o ya se recordó: limpiar.
    await this.ctx.storage.deleteAll();
  }
}
