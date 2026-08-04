// Horario de atención.
//
// Los Workers corren en UTC, así que no se puede usar getHours() del
// servidor: daría la hora equivocada. Intl.DateTimeFormat con la zona
// horaria del negocio da la hora local real, y maneja el horario de
// verano solo.

import { SITE } from "./site";

interface HoraLocal {
  dia: number; // 0 = domingo … 6 = sábado
  minutos: number; // minutos desde medianoche
}

function ahoraLocal(zona: string, fecha = new Date()): HoraLocal {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(fecha);

  const buscar = (tipo: string) =>
    partes.find((p) => p.type === tipo)?.value ?? "";

  const dias: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };

  const hora = Number(buscar("hour"));
  // Algunas plataformas devuelven "24" para la medianoche.
  const horaNormalizada = hora === 24 ? 0 : hora;

  return {
    dia: dias[buscar("weekday")] ?? 0,
    minutos: horaNormalizada * 60 + Number(buscar("minute")),
  };
}

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** ¿El negocio está abierto en este momento? */
export function estaAbierto(fecha = new Date()): boolean {
  const { dia, minutos } = ahoraLocal(SITE.zonaHoraria, fecha);
  const franja = SITE.horario[dia];
  if (!franja) return false;
  return minutos >= aMinutos(franja.abre) && minutos < aMinutos(franja.cierra);
}

/** Texto tipo "Abrimos mañana a las 09:00" para el aviso fuera de horario. */
export function proximaApertura(fecha = new Date()): string {
  const { dia, minutos } = ahoraLocal(SITE.zonaHoraria, fecha);
  const nombres = [
    "el domingo", "el lunes", "el martes", "el miércoles",
    "el jueves", "el viernes", "el sábado",
  ];

  // ¿Abre más tarde hoy mismo?
  const hoy = SITE.horario[dia];
  if (hoy && minutos < aMinutos(hoy.abre)) {
    return `Abrimos hoy a las ${hoy.abre}`;
  }

  // Buscar el siguiente día con horario (hasta una semana adelante).
  for (let i = 1; i <= 7; i++) {
    const siguiente = (dia + i) % 7;
    const franja = SITE.horario[siguiente];
    if (franja) {
      const cuando = i === 1 ? "mañana" : nombres[siguiente];
      return `Abrimos ${cuando} a las ${franja.abre}`;
    }
  }
  return "";
}
