// La "memoria" del bot: qué paso lleva cada número de teléfono.
// Se guarda en Workers KV como JSON, con expiración de 24 h
// (si el cliente deja la conversación a medias, al día siguiente empieza limpio).

import type { Env, Session } from "./types";
import { EMPTY_SESSION } from "./types";

const TTL_SECONDS = 60 * 60 * 24; // 24 horas

export async function getSession(env: Env, phone: string): Promise<Session> {
  const raw = await env.SESSIONS.get(`session:${phone}`);
  if (!raw) return { ...EMPTY_SESSION, cart: [] };
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return { ...EMPTY_SESSION, cart: [] };
  }
}

export async function saveSession(
  env: Env,
  phone: string,
  session: Session,
): Promise<void> {
  session.updatedAt = Date.now();
  await env.SESSIONS.put(`session:${phone}`, JSON.stringify(session), {
    expirationTtl: TTL_SECONDS,
  });
}

export async function resetSession(env: Env, phone: string): Promise<void> {
  await env.SESSIONS.delete(`session:${phone}`);
}
