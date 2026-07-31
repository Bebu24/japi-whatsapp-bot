// Páginas a las que Stripe devuelve al cliente después del checkout.
// Las sirve el propio Worker: así el sistema es autocontenido y no depende
// de otro hosting. Al adaptarlo a un cliente, aquí se cambian los colores
// y el nombre — o se apunta a una página de su sitio.

const MARCA = "Japi";
const COLOR = "#e07a3f"; // acento cálido, acorde a la marca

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
