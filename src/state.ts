// El nombre del Durable Object es el teléfono del cliente.

import type { Env, Session } from "./types";

function conversationFor(env: Env, phone: string) {
  const id = env.CONVERSATIONS.idFromName(phone);
  return env.CONVERSATIONS.get(id);
}

/** true = reintento de Meta. */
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
  // El objeto necesita el teléfono para mandar el recordatorio.
  return conversationFor(env, phone).store(session, phone);
}

export function resetSession(env: Env, phone: string): Promise<void> {
  return conversationFor(env, phone).clear();
}
