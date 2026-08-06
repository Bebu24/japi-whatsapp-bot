// Registro de pedidos en D1 (la base SQL de Cloudflare).
//
// Sin esto, un pedido existe solo como mensaje de WhatsApp: si el dueño
// borra el chat, se perdió. Aquí queda guardado, consultable y con folio.
//
// D1 es OPCIONAL: si el binding no está configurado, el bot sigue
// funcionando igual y solo deja un aviso en los logs.

import { SITE } from "./site";
import type { CartItem, Env } from "./types";

export type EstadoPedido = "cotizacion" | "pendiente" | "pagado";

export interface Pedido {
  folio: string;
  creado_en: string;
  telefono: string;
  articulos: string; // JSON del carrito
  total: number; // pesos
  estado: EstadoPedido;
  entrega?: string | null; // JSON de la entrega (puede faltar en pedidos viejos)
}

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS pedidos (
  folio TEXT PRIMARY KEY,
  creado_en TEXT NOT NULL,
  telefono TEXT NOT NULL,
  articulos TEXT NOT NULL,
  total INTEGER NOT NULL,
  estado TEXT NOT NULL,
  entrega TEXT
);`;

// Se crea la tabla una vez por isolate; es barato y evita que Sergio
// tenga que correr SQL a mano al dar de alta un cliente.
let esquemaListo = false;
async function prepararEsquema(db: D1Database): Promise<void> {
  if (esquemaListo) return;
  await db.exec(ESQUEMA.replace(/\n/g, " ").trim());
  // Migración para bases creadas antes de que existiera la columna.
  // Falla sin consecuencias si la columna ya está.
  try {
    await db.exec("ALTER TABLE pedidos ADD COLUMN entrega TEXT");
  } catch {
    /* la columna ya existe */
  }
  esquemaListo = true;
}

/**
 * Folio corto y legible; sin caracteres que se confundan (O/0, I/1).
 * 6 caracteres sobre 32 símbolos ≈ mil millones de combinaciones: con
 * 5 había ~6 colisiones por cada 20 mil folios, y como el folio es clave
 * primaria, una colisión perdería el pedido.
 */
export function nuevoFolio(): string {
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let codigo = "";
  for (const b of bytes) codigo += abc[b % abc.length];
  return `${SITE.prefijoPedido}-${codigo}`;
}

export async function guardarPedido(
  env: Env,
  folio: string,
  telefono: string,
  cart: CartItem[],
  estado: EstadoPedido,
  entrega?: unknown,
): Promise<void> {
  if (!env.DB) {
    console.warn("Sin binding D1: el pedido no se guardó (solo WhatsApp).");
    return;
  }
  try {
    await prepararEsquema(env.DB);
    const total = cart.reduce((s, i) => s + (i.priceMXN ?? 0) * i.qty, 0);
    await env.DB.prepare(
      `INSERT INTO pedidos (folio, creado_en, telefono, articulos, total, estado, entrega)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        folio,
        new Date().toISOString(),
        telefono,
        JSON.stringify(cart),
        total,
        estado,
        entrega ? JSON.stringify(entrega) : null,
      )
      .run();
  } catch (err) {
    // Un fallo al guardar nunca debe tumbar la conversación del cliente.
    console.error("error guardando pedido", err);
  }
}

export async function marcarPagado(env: Env, folio: string): Promise<void> {
  if (!env.DB || !folio) return;
  try {
    await prepararEsquema(env.DB);
    await env.DB.prepare(`UPDATE pedidos SET estado = 'pagado' WHERE folio = ?`)
      .bind(folio)
      .run();
  } catch (err) {
    console.error("error marcando pedido como pagado", err);
  }
}

export async function obtenerPedido(
  env: Env,
  folio: string,
): Promise<Pedido | null> {
  if (!env.DB) return null;
  await prepararEsquema(env.DB);
  const fila = await env.DB.prepare(
    `SELECT folio, creado_en, telefono, articulos, total, estado, entrega
     FROM pedidos WHERE folio = ?`,
  )
    .bind(folio)
    .first<Pedido>();
  return fila ?? null;
}

export async function listarPedidos(env: Env, limite = 100): Promise<Pedido[]> {
  if (!env.DB) return [];
  await prepararEsquema(env.DB);
  const { results } = await env.DB.prepare(
    `SELECT folio, creado_en, telefono, articulos, total, estado, entrega
     FROM pedidos ORDER BY creado_en DESC LIMIT ?`,
  )
    .bind(limite)
    .all<Pedido>();
  return results ?? [];
}
