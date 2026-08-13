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
const MODELO_POR_DEFECTO = "@cf/google/gemma-4-26b-a4b-it";

/**
 * Intenta entender un mensaje libre. Devuelve null si la IA está
 * apagada, si falla, o si no reconoció nada — en todos esos casos
 * el bot sigue con su comportamiento normal.
 */
export async function interpretar(
  env: Env,
  mensaje: string,
): Promise<Interpretacion | null> {
  if (env.AI_ENABLED !== "true" || !env.AI) {
    // Diagnóstico: distingue "apagada a propósito" de "binding ausente".
    console.log(
      `[ai] no se usa — AI_ENABLED="${env.AI_ENABLED}" binding=${Boolean(env.AI)}`,
    );
    return null;
  }

  // Mensajes muy cortos no valen la llamada: "hola", "1", "ok".
  if (mensaje.trim().length < 6) return null;

  const catalogoTexto = CATALOG.map((p) => {
    const vars = p.variantes
      ? ` | ${p.variantes.etiqueta}: ${p.variantes.opciones.join(", ")}`
      : "";
    const pers = p.customizable ? " | admite personalización" : "";
    return `- ${p.id}: ${p.name}${vars}${pers}`;
  }).join("\n");

  const system = `Eres un extractor de datos para una tienda de dulces. NO conversas.
Devuelves ÚNICAMENTE un objeto JSON, sin explicaciones ni markdown.

Catálogo disponible:
${catalogoTexto}

Formato de respuesta:
{"articulos":[{"productId":"id-exacto-del-catalogo","variante":"opción exacta o null","cantidad":número,"personalizacion":"texto o null"}],"esPregunta":false}

Reglas:
- productId debe ser EXACTAMENTE uno de los ids listados. Si no estás seguro, omite el artículo.
- variante debe ser EXACTAMENTE una de las opciones listadas para ese producto.
- Si el mensaje es una pregunta y no un pedido, devuelve {"articulos":[],"esPregunta":true}.
- Si no reconoces ningún producto, devuelve {"articulos":[],"esPregunta":false}.
- NUNCA inventes productos, precios ni sabores.`;

  try {
    const modelo = env.AI_MODEL?.trim() || MODELO_POR_DEFECTO;
    const respuesta = (await env.AI.run(modelo as never, {
      messages: [
        { role: "system", content: system },
        { role: "user", content: mensaje.slice(0, 500) },
      ],
      max_tokens: 300,
      temperature: 0.1, // baja: queremos extracción, no creatividad
    })) as { response?: string };

    const crudo = respuesta?.response ?? "";
    const lectura = validar(crudo);
    console.log(
      `[ai] "${mensaje.slice(0, 40)}" → ${
        lectura ? `${lectura.articulos.length} artículos, pregunta=${lectura.esPregunta}` : "sin lectura"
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
function validar(crudo: string): Interpretacion | null {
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
