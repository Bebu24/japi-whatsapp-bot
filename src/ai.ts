// El modelo solo extrae datos; nunca le escribe al cliente.
// Precios y textos salen siempre de catalog.ts y site.ts.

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

// Se puede cambiar por variable si Cloudflare retira el modelo.
// llama-3.3-70b fue el más rápido con resultado correcto en /ai-test (1.3 s).
const MODELO_POR_DEFECTO = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

// Según el modelo, la respuesta llega en { response } o en el formato de OpenAI.
function extraerTexto(r: unknown): string {
  const x = r as any;
  if (typeof x?.response === "string" && x.response) return x.response;
  const msg = x?.choices?.[0]?.message;
  if (typeof msg?.content === "string" && msg.content) return msg.content;
  // Algunos modelos dejan el JSON dentro del razonamiento.
  if (typeof msg?.reasoning_content === "string") return msg.reasoning_content;
  return "";
}

/** Llamada directa al modelo. También la usa /ai-test. */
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
    // Con margen, para que el JSON no llegue cortado.
    max_tokens: 2000,
    temperature: 0.1,
  });
  return extraerTexto(r);
}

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

/** Devuelve null si la IA está apagada, falla o no reconoce nada. */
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

  // "hola", "1", "ok" no valen una llamada al modelo.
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
    const detalle =
      err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(
      `[ai] falló el modelo "${env.AI_MODEL || MODELO_POR_DEFECTO}" → ${detalle}`,
    );
    return null;
  }
}

/** Descarta productos, variantes y cantidades que no existan en el catálogo. */
export function validar(crudo: string): Interpretacion | null {
  // A veces el JSON viene envuelto en ```json.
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
    if (!producto) continue;

    let variante: string | undefined;
    if (producto.variantes) {
      const propuesta = String(item?.variante ?? "").trim();
      variante = producto.variantes.opciones.find(
        (o) => o.toLowerCase() === propuesta.toLowerCase(),
      );
      // Sin variante válida, se pregunta por chat.
    }

    const n = Number(item?.cantidad);
    const cantidad = Number.isFinite(n) && n >= 1 && n <= 99 ? Math.floor(n) : 1;

    const texto = String(item?.personalizacion ?? "").trim();
    const personalizacion =
      producto.customizable && texto && texto !== "null" ? texto.slice(0, 300) : undefined;

    articulos.push({ productId: producto.id, variante, cantidad, personalizacion });
  }

  return { articulos, esPregunta: Boolean(datos?.esPregunta) };
}
