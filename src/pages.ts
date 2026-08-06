// Páginas a las que Stripe devuelve al cliente después del checkout.
// Las sirve el propio Worker: así el sistema es autocontenido y no depende
// de otro hosting. Al adaptarlo a un cliente, aquí se cambian los colores
// y el nombre — o se apunta a una página de su sitio.

import type { Pedido } from "./db";
import { SITE } from "./site";

const MARCA = SITE.nombre;
const COLOR = SITE.color;

function pagina(titulo: string, emoji: string, mensaje: string, nota: string) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titulo} · ${MARCA}</title>
<style>
  :root { color-scheme: light; }
  body {
    margin: 0; min-height: 100vh;
    display: flex; align-items: center; justify-content: center;
    background: #faf6f2;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    color: #2c2622; padding: 24px;
  }
  .tarjeta {
    background: #fff; border-radius: 20px; padding: 40px 32px;
    max-width: 380px; width: 100%; text-align: center;
    box-shadow: 0 8px 32px rgba(0,0,0,.08);
  }
  .emoji { font-size: 56px; line-height: 1; margin-bottom: 16px; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { font-size: 15px; line-height: 1.6; color: #5c5249; margin: 0 0 24px; }
  .marca { font-weight: 700; color: ${COLOR}; letter-spacing: .5px; }
  .nota {
    font-size: 12px; color: #8a7f75; border-top: 1px solid #ece5de;
    padding-top: 16px; margin: 0;
  }
</style>
</head>
<body>
  <main class="tarjeta">
    <div class="emoji">${emoji}</div>
    <h1>${titulo}</h1>
    <p>${mensaje}</p>
    <p class="marca">${MARCA}</p>
    <p class="nota">${nota}</p>
  </main>
</body>
</html>`;
}

export const PAGINA_GRACIAS = pagina(
  "¡Gracias por tu pedido!",
  "🧡",
  "Tu pago se procesó correctamente. Puedes cerrar esta ventana y volver a WhatsApp: ahí te confirmamos la entrega.",
  "Modo de demostración · pago de prueba, no se cobró dinero real.",
);

export const PAGINA_CANCELADO = pagina(
  "Pago cancelado",
  "🛒",
  "No se realizó ningún cargo. Tu pedido sigue guardado: vuelve a WhatsApp y escribe <strong>menú</strong> para retomarlo.",
  "Modo de demostración.",
);


// ---------- Panel de pedidos (/pedidos) ----------

function escapar(t: string): string {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const ETIQUETA: Record<string, string> = {
  cotizacion: "Por cotizar",
  pendiente: "Pendiente de pago",
  pagado: "Pagado",
};

export function paginaPedidos(pedidos: Pedido[], hayDB: boolean): string {
  const filas = pedidos
    .map((p) => {
      let articulos = "";
      try {
        const items = JSON.parse(p.articulos) as {
          qty: number;
          name: string;
          note?: string;
        }[];
        articulos = items
          .map(
            (i) =>
              `${i.qty} × ${escapar(i.name)}` +
              (i.note ? `<br><span class="nota">✏️ ${escapar(i.note)}</span>` : ""),
          )
          .join("<br>");
      } catch {
        articulos = escapar(p.articulos);
      }

      // Entrega: enlace al mapa si el cliente compartió ubicación.
      let entrega = '<span class="tenue">—</span>';
      if (p.entrega) {
        try {
          const e = JSON.parse(p.entrega) as {
            tipo: string;
            lat?: number;
            lng?: number;
            direccion?: string;
          };
          if (e.tipo === "tienda") {
            entrega = "🏪 Recoge";
          } else {
            const dir = e.direccion ? escapar(e.direccion) : "A domicilio";
            entrega =
              e.lat !== undefined && e.lng !== undefined
                ? `🛵 <a href="https://maps.google.com/?q=${e.lat},${e.lng}" target="_blank" rel="noopener">${dir}</a>`
                : `🛵 ${dir}`;
          }
        } catch {
          /* dato corrupto: se deja el guion */
        }
      }

      const fecha = new Date(p.creado_en).toLocaleString("es-MX", {
        dateStyle: "short",
        timeStyle: "short",
      });
      const tel = escapar(p.telefono);

      // Solo se puede confirmar manualmente lo que aún no está pagado.
      // Sirve para transferencia, CoDi o efectivo: el dueño ve el depósito
      // y toca el botón; el cliente recibe la confirmación en su chat.
      const accion =
        p.estado === "pagado"
          ? '<span class="tenue">—</span>'
          : `<form method="POST" action="/pedidos/confirmar" onsubmit="return confirm('¿Confirmar que el pedido ${escapar(p.folio)} ya fue pagado? Se le avisará al cliente por WhatsApp.')">
               <input type="hidden" name="folio" value="${escapar(p.folio)}">
               <button type="submit">Marcar pagado</button>
             </form>`;

      return `<tr>
        <td><strong>${escapar(p.folio)}</strong><br><span class="tenue">${fecha}</span></td>
        <td><a href="https://wa.me/${tel}" target="_blank" rel="noopener">${tel}</a></td>
        <td>${articulos}</td>
        <td>${entrega}</td>
        <td class="der">$${p.total.toLocaleString("es-MX")}</td>
        <td><span class="estado ${escapar(p.estado)}">${ETIQUETA[p.estado] ?? escapar(p.estado)}</span></td>
        <td>${accion}</td>
      </tr>`;
    })
    .join("");

  const vacio = hayDB
    ? "<p class='aviso'>Todavía no hay pedidos registrados.</p>"
    : "<p class='aviso'>La base de datos D1 no está configurada: los pedidos no se están guardando. Ver el README.</p>";

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pedidos · ${MARCA}</title>
<style>
  body { margin:0; background:#faf6f2; color:#2c2622; padding:24px;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  header { max-width:1000px; margin:0 auto 20px; display:flex;
    align-items:baseline; gap:12px; flex-wrap:wrap; }
  h1 { font-size:20px; margin:0; }
  .marca { color:${COLOR}; font-weight:700; }
  .tenue { color:#8a7f75; font-size:12px; }
  .contenedor { max-width:1000px; margin:0 auto; background:#fff;
    border-radius:16px; box-shadow:0 4px 20px rgba(0,0,0,.06); overflow-x:auto; }
  table { border-collapse:collapse; width:100%; font-size:14px; }
  th { text-align:left; padding:14px 16px; background:#f4ede6;
    font-size:12px; text-transform:uppercase; letter-spacing:.4px; color:#7a6e63; }
  td { padding:14px 16px; border-top:1px solid #f0e9e2; vertical-align:top; }
  .der { text-align:right; white-space:nowrap; }
  a { color:${COLOR}; }
  .nota { color:#8a7f75; font-size:12px; }
  .estado { font-size:12px; padding:4px 10px; border-radius:999px; white-space:nowrap; }
  .estado.pagado { background:#e3f4e6; color:#1f6b32; }
  .estado.pendiente { background:#fdf0dd; color:#8a5a12; }
  .estado.cotizacion { background:#eceff3; color:#4a5560; }
  .aviso { max-width:1000px; margin:16px auto; color:#7a6e63; }
  button { font: inherit; font-size:13px; padding:7px 12px; border-radius:8px;
    border:1px solid ${COLOR}; background:#fff; color:${COLOR}; cursor:pointer;
    white-space:nowrap; }
  button:hover { background:${COLOR}; color:#fff; }
  form { margin:0; }
</style>
</head>
<body>
  <header>
    <h1>Pedidos</h1>
    <span class="marca">${MARCA}</span>
    <span class="tenue">${pedidos.length} más recientes · modo de demostración</span>
  </header>
  ${
    pedidos.length
      ? `<div class="contenedor"><table>
    <thead><tr><th>N.º de pedido</th><th>Cliente</th><th>Artículos</th><th>Entrega</th><th>Total</th><th>Estado</th><th>Acción</th></tr></thead>
    <tbody>${filas}</tbody></table></div>`
      : vacio
  }
</body>
</html>`;
}
