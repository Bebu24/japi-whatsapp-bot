// Interpretación de lenguaje natural.
//
// ============================================================
// REGLA DE ORO: EL MODELO NUNCA LE ESCRIBE AL CLIENTE.
// Su único trabajo es traducir "quiero 3 de gomitas de toronja"
// a datos estructurados. A partir de ahí manda el código de
// siempre: valida contra el catálogo, calcula con los precios
// reales y responde con los textos de site.ts.
//
// Por qué importa: si el modelo redactara, podría inventar un
// precio o prometer una entrega, y el negocio quedaría atado a
// esa promesa (le pasó a Air Canada en 2024 y perdió en corte).
// Como no redacta, no puede prometer nada.
// ============================================================

import { CATALOG, findProduct } from "./catalog";
import type { Env } from "./types";

/** Un artículo que el cliente pidió en su mensaje. */
export interface ArticuloDetectado {
  productId: string;
  variante?: string;
  cantidad: number;
  personalizacion?: string;
}

export interface Interpretacion {
  articulos: ArticuloDetectado[];
  /** true si el mensaje parece una pregunta, no un pedido. */
  esPregunta: boolean;
}

// El catálogo de modelos de Cloudflare cambia: van deprecando unos y
// agregando otros. Por eso el modelo es una variable — si Cloudflare retira
// el actual, se cambia en wrangler.jsonc sin tocar código.
// Para ver cuáles funcionan hoy en tu cuenta, sin desplegar nada:
// dashboard → AI → Workers AI → Playground.
// Elegido comparando modelos con /ai-test sobre la tarea real:
//   llama-3.3-70b-fp8-fast  1.3 s  ✅ correcto
//   mistral-7b-v0.1         4.9 s  ❌ puso la personalización en "variante"
//   gemma-4-26b (razonador)  7.1 s  ✅ correcto, pero 5× más lento
//   glm-4.7-flash           10.5 s  ❌ inventó el id "oblas-personalizadas"
// Los modelos de razonamiento son lentos para extraer datos: piensan antes
// de escribir, y aquí no hay nada que razonar.
const MODELO_POR_DEFECTO = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

// Los modelos de Workers AI no responden todos igual: unos devuelven
// { response: "..." } y otros el formato de OpenAI
// { choices: [{ message: { content: "..." } }] }. Los de razonamiento
// además separan su "pensamiento" en reasoning_content.
function extraerTexto(r: unknown): string {
  const x = r as any;
  if (typeof x?.response === "string" && x.response) return x.response;
  const msg = x?.choices?.[0]?.message;
  if (typeof msg?.content === "string" && msg.content) return msg.content;
  // Último recurso: algunos modelos dejan el JSON dentro del razonamiento.
  if (typeof msg?.reasoning_content === "string") return msg.reasoning_content;
  return "";
}

/** Llamada cruda al modelo. Expuesta para el probador de /ai-test. */
export async function llamarModelo(
  env: Env,
  modelo: string,
  system: string,
  usuario: string,
): Promise<string> {
  const r = await env.AI!.run(modelo as never, {
    messages: [
      { role: "system", content: system },
      { role: "user", content: usuario },
    ],
    // Holgado: los modelos de razonamiento gastan tokens "pensando" antes
    // de escribir el JSON, y si se corta a media palabra el JSON queda
    // inválido y la interpretación se pierde entera.
    max_tokens: 2000,
    temperature: 0.1, // baja: queremos extracción, no creatividad
  });
  return extraerTexto(r);
}

/** Construye las instrucciones a partir del catálogo real. */
export function construirSystem(): string {
  const catalogoTexto = CATALOG.map((p) => {
    const vars = p.variantes
      ? ` | ${p.variantes.etiqueta}: ${p.variantes.opciones.join(", ")}`
      : "";
    const pers = p.customizable ? " | admite personalización" : "";
    return `- ${p.id}: ${p.name}${vars}${pers}`;
  }).join("\n");

  return `Eres un extractor de datos para una tienda de dulces. NO conversas.
Devuelves ÚNICAMENTE un objeto JSON, sin explicaciones ni markdown.

Catálogo disponible:
${catalogoTexto}

Formato de respuesta:
{"articulos":[{"productId":"id-exacto-del-catalogo","variante":"opción exacta o null","cantidad":número,"personalizacion":"texto o null"}],"esPregunta":false}

Reglas:
- Responde el JSON en UNA SOLA LÍNEA, sin saltos de línea, sin espacios de
  indentación y sin bloques de código. Cada espacio extra cuesta tiempo.
- No expliques tu razonamiento. Solo el JSON.
- productId debe ser EXACTAMENTE uno de los ids listados. Si no estás seguro, omite el artículo.
- variante debe ser EXACTAMENTE una de las opciones listadas para ese producto.
- Si el mensaje es una pregunta y no un pedido, devuelve {"articulos":[],"esPregunta":true}.
- Si no reconoces ningún producto, devuelve {"articulos":[],"esPregunta":false}.
- NUNCA inventes productos, precios ni sabores.`;
}

/**
 * Intenta entender un mensaje libre. Devuelve null si la IA está apagada,
 * si falla, o si no reconoció nada — en todos esos casos el bot sigue con
 * su comportamiento normal.
 */
export async function interpretar(
  env: Env,
  mensaje: string,
): Promise<Interpretacion | null> {
  if (env.AI_ENABLED !== "true" || !env.AI) {
    console.log(
      `[ai] no se usa — AI_ENABLED="${env.AI_ENABLED}" binding=${Boolean(env.AI)}`,
    );
    return null;
  }

  // Mensajes muy cortos no valen la llamada: "hola", "1", "ok".
  if (mensaje.trim().length < 6) return null;

  try {
    const modelo = env.AI_MODEL?.trim() || MODELO_POR_DEFECTO;
    const crudo = await llamarModelo(
      env,
      modelo,
      construirSystem(),
      mensaje.slice(0, 500),
    );
    const lectura = validar(crudo);
    console.log(
      `[ai] "${mensaje.slice(0, 40)}" → ${
        lectura
          ? `${lectura.articulos.length} artículos, pregunta=${lectura.esPregunta}`
          : "sin lectura"
      }`,
    );
    return lectura;
  } catch (err) {
    // El mensaje real importa: normalmente dice si el modelo no existe,
    // si fue deprecado o si se acabó la cuota.
    const detalle =
      err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(
      `[ai] falló el modelo "${env.AI_MODEL || MODELO_POR_DEFECTO}" → ${detalle}`,
    );
    return null;
  }
}

/**
 * Valida la salida del modelo contra el catálogo real.
 * Todo lo que no exista se descarta: el modelo no puede introducir
 * productos, sabores ni cantidades imposibles.
 */
export function validar(crudo: string): Interpretacion | null {
  // El modelo a veces envuelve el JSON en ```json ... ```
  const limpio = crudo.replace(/```json|```/g, "").trim();
  const inicio = limpio.indexOf("{");
  const fin = limpio.lastIndexOf("}");
  if (inicio < 0 || fin < inicio) return null;

  let datos: any;
  try {
    datos = JSON.parse(limpio.slice(inicio, fin + 1));
  } catch {
    console.warn("IA devolvió JSON inválido");
    return null;
  }

  const articulos: ArticuloDetectado[] = [];

  for (const item of Array.isArray(datos?.articulos) ? datos.articulos : []) {
    const producto = findProduct(String(item?.productId ?? ""));
    if (!producto) continue; // producto inventado: fuera

    // La variante debe existir en ese producto exactamente.
    let variante: string | undefined;
    if (producto.variantes) {
      const propuesta = String(item?.variante ?? "").trim();
      variante = producto.variantes.opciones.find(
        (o) => o.toLowerCase() === propuesta.toLowerCase(),
      );
      // Sin sabor válido, el bot lo preguntará por chat.
    }

    const n = Number(item?.cantidad);
    const cantidad = Number.isFinite(n) && n >= 1 && n <= 99 ? Math.floor(n) : 1;

    // La personalización solo se conserva si el producto la admite.
    const texto = String(item?.personalizacion ?? "").trim();
    const personalizacion =
      producto.customizable && texto && texto !== "null" ? texto.slice(0, 300) : undefined;

    articulos.push({ productId: producto.id, variante, cantidad, personalizacion });
  }

  return { articulos, esPregunta: Boolean(datos?.esPregunta) };
}
