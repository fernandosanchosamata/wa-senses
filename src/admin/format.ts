
// Each view supplies its request-local business time zone in opts.
// UTC is a neutral fallback; no mutable global or member example configuration.
const BUSINESS_TZ = "UTC";

/** Fecha + hora en la zona del negocio (reemplaza `new Date(x).toLocaleString("es-MX")`). */
export function fmtDateTime(
  ts: number | string | Date,
  opts: Intl.DateTimeFormatOptions = {},
): string {
  return new Date(ts).toLocaleString("es-MX", { timeZone: BUSINESS_TZ, ...opts });
}

/** Solo fecha en la zona del negocio (reemplaza `new Date(x).toLocaleDateString("es-MX")`). */
export function fmtDate(
  ts: number | string | Date,
  opts: Intl.DateTimeFormatOptions = {},
): string {
  return new Date(ts).toLocaleDateString("es-MX", { timeZone: BUSINESS_TZ, ...opts });
}
