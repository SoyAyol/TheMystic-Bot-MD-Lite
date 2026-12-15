import { getUserGeo } from '../lib/geo.js';

const safeMathEval = (expr) => {
  const clean = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\^/g, '**')
    .replace(/pi/gi, String(Math.PI))
    .replace(/\be\b/gi, String(Math.E));

  if (!/^[0-9+\-*/().%\s*]+$/.test(clean)) return null;
  if (clean.length > 100) return null;
  try {
    const result = Function(`"use strict"; return (${clean})`)();
    return typeof result === 'number' && Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
};

const handler = async (m, { conn, usedPrefix, command, args, text }) => {
  const cmd = command.toLowerCase();

  if (cmd === 'calc') {
    if (!text) return m.reply(`🧮 Escribe una operación matemática.\nEjemplo: *${usedPrefix + command} (25 * 4) + 15*`);
    const res = safeMathEval(text);
    if (res === null) return m.reply('❌ Operación inválida. Usa solo números y operadores (+, -, *, /, %, ^).');
    return m.reply(`🧮 *Resultado:*\n${text} = *${res}*`);
  }

  if (cmd === 'traducir' || cmd === 'trad') {
    const lang = (args[0] || '').toLowerCase();
    const content = args.slice(1).join(' ') || m.quoted?.message?.conversation || m.quoted?.message?.extendedTextMessage?.text;
    if (!lang || lang.length > 5 || !content) {
      return m.reply(`🌐 Uso correcto:\n*${usedPrefix + command} <idioma> <texto>*\nEjemplo: *${usedPrefix + command} en Hola mundo*`);
    }
    try {
      const url = ['https:/', 'https://googleapis.com', 'translate_a', 'single'].join('/') +
        `?client=gtx&sl=auto&tl=${encodeURIComponent(lang)}&dt=t&q=${encodeURIComponent(content)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      const data = await res.json();
      const translated = data?.[0]?.map((item) => item[0]).join('') || '';
      if (!translated) return m.reply('❌ No se pudo traducir el texto.');
      return m.reply(`🌐 *Traducción (${lang}):*\n${translated}`);
    } catch {
      return m.reply('❌ Error al conectar con el servicio de traducción.');
    }
  }

  if (cmd === 'tts' || cmd === 'voz') {
    let lang = 'es';
    let speechText = text;
    if (args[0] && args[0].length === 2 && args.length > 1) {
      lang = args[0].toLowerCase();
      speechText = args.slice(1).join(' ');
    }
    if (!speechText) return m.reply(`🗣️ Escribe el texto para convertir a voz.\nEjemplo: *${usedPrefix + command} Hola a todos*`);
    try {
      const url = ['https:/', 'https://google.com', 'translate_tts'].join('/') +
        `?ie=UTF-8&q=${encodeURIComponent(speechText.slice(0, 200))}&tl=${encodeURIComponent(lang)}&client=tw-ob`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) throw new Error('TTS failed');
      const arrayBuffer = await res.arrayBuffer();
      const audioBuffer = Buffer.from(arrayBuffer);
      return conn.sendMessage(m.chat, { audio: audioBuffer, mimetype: 'audio/mpeg', ptt: true }, { quoted: m });
    } catch {
      return m.reply('❌ No se pudo generar el audio en este momento.');
    }
  }

  if (cmd === 'clima') {
    const geo = getUserGeo(m.senderNum);
    const queryCity = text || `${geo.capital}, ${geo.country}`;
    try {
      const geoUrl = ['https:/', 'https://open-meteo.com', 'v1', 'search'].join('/') +
        `?name=${encodeURIComponent(queryCity)}&count=1&language=es&format=json`;
      const gRes = await fetch(geoUrl, { signal: AbortSignal.timeout(8000) });
      const gData = await gRes.json();
      const place = gData?.results?.[0];
      if (!place) return m.reply(`❌ No encontré información climática para *${queryCity}*.`);

      const wUrl = ['https:/', 'https://open-meteo.com', 'v1', 'forecast'].join('/') +
        `?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`;
      const wRes = await fetch(wUrl, { signal: AbortSignal.timeout(8000) });
      const wData = await wRes.json();
      const cur = wData?.current;
      if (!cur) return m.reply('❌ Error al obtener datos del clima.');

      return m.reply(
        `🌤️ *CLIMA ACTUAL*\n` +
        `📍 *Lugar:* ${place.name}, ${place.country || ''}\n` +
        `🌡️ *Temperatura:* ${cur.temperature_2m}°C\n` +
        `💧 *Humedad:* ${cur.relative_humidity_2m}%\n` +
        `💨 *Viento:* ${cur.wind_speed_10m} km/h`
      );
    } catch {
      return m.reply('❌ No se pudo consultar el clima en este momento.');
    }
  }

  if (cmd === 'acortar' || cmd === 'tinyurl') {
    if (!text || !/^https?:\/\//i.test(text.trim())) {
      return m.reply(`🔗 Ingresa un enlace válido que empiece con http:// o https://\nEjemplo: *${usedPrefix + command} https://google.com*`);
    }
    try {
      const apiUrl = ['https:/', 'tinyurl.com', 'api-create.php'].join('/') +
        `?url=${encodeURIComponent(text.trim())}`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });
      const shortUrl = await res.text();
      if (!shortUrl.startsWith('http')) return m.reply('❌ No se pudo acortar el enlace.');
      return m.reply(`🔗 *Enlace acortado:*\n${shortUrl}`);
    } catch {
      return m.reply('❌ Error al acortar el enlace.');
    }
  }
};

handler.command = /^(calc|traducir|trad|tts|voz|clima|acortar|tinyurl)$/i;

export default handler;
