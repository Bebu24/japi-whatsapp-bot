// Acceso al estado de la conversación.
// Cada número de teléfono tiene su propio Durable Object; el nombre del
// objeto es el número, así que las llamadas de un mismo cliente siempre
// caen en la misma instancia.

import type { Env, Session } from "./types";

function conversationFor(env: Env, phone: string) {
  const id = env.CONVERSATIONS.idFromName(phone);
  return env.CONVERSATIONS.get(id);
}

/** true = este webhook ya se procesó antes (reintento de Meta). */
export function esMensajeRepetido(
  env: Env,
  phone: string,
  messageId: string,
): Promise<boolean> {
  return conversationFor(env, phone).yaProcesado(messageId);
}

export function getSession(env: Env, phone: string): Promise<Session> {
  return conversationFor(env, phone).load();
}

export function saveSession(
  env: Env,
  phone: string,
  session: Session,
): Promise<void> {
  // El teléfono se guarda dentro del objeto porque el propio DO necesita
  // poder escribirle al cliente (recordatorio de pedido abandonado).
  return conversationFor(env, phone).store(session, phone);
}

export function resetSession(env: Env, phone: string): Promise<void> {
  return conversationFor(env, phone).clear();
}
