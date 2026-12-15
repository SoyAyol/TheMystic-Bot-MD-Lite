const COUNTRY_MAP = [
  ['52', 'Ciudad de México, México', 'America/Mexico_City'],
  ['54', 'Buenos Aires, Argentina', 'America/Argentina/Buenos_Aires'],
  ['57', 'Bogotá, Colombia', 'America/Bogota'],
  ['51', 'Lima, Perú', 'America/Lima'],
  ['56', 'Santiago, Chile', 'America/Santiago'],
  ['58', 'Caracas, Venezuela', 'America/Caracas'],
  ['593', 'Quito, Ecuador', 'America/Guayaquil'],
  ['591', 'La Paz, Bolivia', 'America/La_Paz'],
  ['595', 'Asunción, Paraguay', 'America/Asuncion'],
  ['598', 'Montevideo, Uruguay', 'America/Montevideo'],
  ['502', 'Ciudad de Guatemala, Guatemala', 'America/Guatemala'],
  ['503', 'San Salvador, El Salvador', 'America/El_Salvador'],
  ['504', 'Tegucigalpa, Honduras', 'America/Tegucigalpa'],
  ['505', 'Managua, Nicaragua', 'America/Managua'],
  ['506', 'San José, Costa Rica', 'America/Costa_Rica'],
  ['507', 'Ciudad de Panamá, Panamá', 'America/Panama'],
  ['53', 'La Habana, Cuba', 'America/Havana'],
  ['1809', 'Santo Domingo, Rep. Dominicana', 'America/Santo_Domingo'],
  ['1829', 'Santo Domingo, Rep. Dominicana', 'America/Santo_Domingo'],
  ['1849', 'Santo Domingo, Rep. Dominicana', 'America/Santo_Domingo'],
  ['1787', 'San Juan, Puerto Rico', 'America/Puerto_Rico'],
  ['1939', 'San Juan, Puerto Rico', 'America/Puerto_Rico'],
  ['34', 'Madrid, España', 'Europe/Madrid'],
  ['55', 'São Paulo, Brasil', 'America/Sao_Paulo'],
  ['1', 'Washington, EE. UU.', 'America/New_York'],
  ['44', 'Londres, Reino Unido', 'Europe/London'],
  ['33', 'París, Francia', 'Europe/Paris'],
  ['49', 'Berlín, Alemania', 'Europe/Berlin'],
  ['39', 'Roma, Italia', 'Europe/Rome'],
  ['351', 'Lisboa, Portugal', 'Europe/Lisbon']
];

// Ordenados de prefijo más largo a más corto para coincidencia exacta
COUNTRY_MAP.sort((a, b) => b[0].length - a[0].length);

export function getUserGeo(jidOrNumber) {
  const digits = String(jidOrNumber || '').split('@')[0].replace(/\D/g, '');
  for (const [prefix, defaultCity, timeZone] of COUNTRY_MAP) {
    if (digits.startsWith(prefix)) {
      return { prefix, defaultCity, timeZone };
    }
  }
  return { prefix: '', defaultCity: 'UTC', timeZone: 'UTC' };
}

export function getUserLocalDateTime(jidOrNumber) {
  const { timeZone } = getUserGeo(jidOrNumber);
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('es-ES', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(now);

    const get = (t) => parts.find((p) => p.type === t)?.value || '00';
    return {
      fecha: `${get('day')}/${get('month')}/${get('year')}`,
      hora: `${get('hour')}:${get('minute')}:${get('second')}`,
      timeZone
    };
  } catch {
    const d = new Date();
    const pad = (n) => (n < 10 ? '0' + n : n);
    return {
      fecha: `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCFullYear() % 100)}`,
      hora: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`,
      timeZone: 'UTC'
    };
  }
}
