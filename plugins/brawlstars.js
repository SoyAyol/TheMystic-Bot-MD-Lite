const CLUB_TYPE = { open: 'Abierto', inviteOnly: 'Solo invitación', closed: 'Cerrado' };

const RANKS_ES = {
  'Bronze I': 'Bronce I', 'Bronze II': 'Bronce II', 'Bronze III': 'Bronce III',
  'Silver I': 'Plata I', 'Silver II': 'Plata II', 'Silver III': 'Plata III',
  'Gold I': 'Oro I', 'Gold II': 'Oro II', 'Gold III': 'Oro III',
  'Diamond I': 'Diamante I', 'Diamond II': 'Diamante II', 'Diamond III': 'Diamante III',
  'Mythic I': 'Mítico I', 'Mythic II': 'Mítico II', 'Mythic III': 'Mítico III',
  'Legendary I': 'Legendario I', 'Legendary II': 'Legendario II', 'Legendary III': 'Legendario III',
  'Masters I': 'Maestros I', 'Masters II': 'Maestros II', 'Masters III': 'Maestros III',
  'Masters': 'Maestros', 'Pro': 'Pro'
};

const RANK_BY_ID = [
  'Sin rango', 'Bronce I', 'Bronce II', 'Bronce III', 'Plata I', 'Plata II', 'Plata III',
  'Oro I', 'Oro II', 'Oro III', 'Diamante I', 'Diamante II', 'Diamante III',
  'Mítico I', 'Mítico II', 'Mítico III', 'Legendario I', 'Legendario II', 'Legendario III',
  'Maestros I', 'Maestros II', 'Maestros III', 'Pro'
];

const cooldowns = new Map();
let totalBrawlersCache = { count: 0, time: 0 };

function checkCooldown(sender) {
  const now = Date.now();
  const last = cooldowns.get(sender) || 0;
  if (now - last < 5000) return false;
  if (cooldowns.size >= 80) cooldowns.delete(cooldowns.keys().next().value);
  cooldowns.set(sender, now);
  return true;
}

function cleanTag(raw) {
  const tag = (raw || '').trim().toUpperCase().replace(/^#/, '').replace(/O/g, '0');
  return /^[0289PYLQGRJCUV]{3,12}$/.test(tag) ? tag : null;
}

async function fetchBrawl(path) {
  const token = (global.brawlToken || '').trim();
  if (!token || token.startsWith('PEGA_AQUI')) return { status: 401 };
  const base = ['https:/', 'bsproxy.royaleapi.dev', 'v1', path].join('/');
  const res = await fetch(base, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) return { status: res.status };
  return { status: 200, data: await res.json() };
}

async function getTotalBrawlers() {
  const now = Date.now();
  if (totalBrawlersCache.count > 0 && now - totalBrawlersCache.time < 43200000) {
    return totalBrawlersCache.count;
  }
  const hosts = ['api.' + 'brawlapi.com', 'brawlapi-v1.pages.dev'];
  for (const h of hosts) {
    try {
      const url = ['https:/', h, 'v1', 'brawlers'].join('/');
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) {
        const json = await res.json();
        const count = Array.isArray(json?.list) ? json.list.length : 0;
        if (count > 0) {
          totalBrawlersCache = { count, time: now };
          return count;
        }
      }
    } catch {}
  }
  return totalBrawlersCache.count;
}

function formatRank(name, id, elo) {
  const label = (name && (RANKS_ES[name] || name)) || RANK_BY_ID[id] || '';
  if (!label || label === 'Sin rango') return elo > 0 ? `${elo} pts` : 'Sin rango';
  return elo > 0 ? `${label} (${elo})` : label;
}

export default {
  command: ['perfil', 'club'],
  run: async (m, { sender, args, usedPrefix, command }) => {
    if (!checkCooldown(sender)) return;

    try {
      if (command === 'perfil') {
        const tag = cleanTag(args[0]);
        if (!tag) return m.reply(`[ ℹ️ ] Envía el TAG de la cuenta deseada, puedes encontrarlo en el perfil (Ejemplo: *${usedPrefix}${command} #PR9QR8GRG*).`);

        const [res, total] = await Promise.all([fetchBrawl(`players/%23${tag}`), getTotalBrawlers()]);
        if (res.status === 404) return m.reply('*[ ⚠️ ] Jugador no encontrado.* Verifica el TAG, puedes encontrarlo en tu perfil (Ejemplo: *#PR9QR8GRG*)');
        if (res.status === 401 || res.status === 403) return m.reply('*[ ❌ ] Token de Brawl Stars inválido o sin configurar.*');
        if (res.status !== 200) return m.reply('*[ ❌ ] No se pudo conectar con Brawl Stars en este momento.*');

        const p = res.data;
        const owned = Array.isArray(p.brawlers) ? p.brawlers.length : 0;
        const curRank = formatRank(p.rankedName, p.rankedRank, p.rankedElo);
        const bestRank = formatRank(
          p.highestAllTimeRankedName || p.highestRankedName,
          p.highestAllTimeRankedRank ?? p.highestRankedRank,
          p.highestAllTimeRankedElo ?? p.highestRankedElo
        );
        const club = p.club?.name ? `${p.club.name} (${p.club.tag})` : 'Sin club';

        return m.reply(
          `╭─〔 *PERFIL BRAWL STARS* 〕─┐\n` +
          `│ 👤 *Nombre:* ${p.name} (${p.tag})\n` +
          `│ 🏆 *Trofeos:* ${p.trophies} (Máx: ${p.highestTrophies})\n` +
          `│ 🎖️ *Competitivo:* ${curRank}\n` +
          `│ 🏅 *Mejor Rango:* ${bestRank}\n` +
          `│ ⭐ *Nivel:* ${p.expLevel}\n` +
          `│ 🤖 *Brawlers:* ${total ? `${owned}/${total}` : owned}\n` +
          `│ 🛡️ *Club:* ${club}\n` +
          `│ ⚔️ *Victorias 3v3:* ${p['3vs3Victories'] ?? 0}\n` +
          `│ 🥇 *Supervivencia Solo:* ${p.soloVictories ?? 0}\n` +
          `│ 👥 *Supervivencia Dúo:* ${p.duoVictories ?? 0}\n` +
          `╰─────────────────────────┘`
        );
      }

      if (command === 'club') {
        const tag = cleanTag(args[0]);
        if (!tag) return m.reply(`*[ ℹ️ ] Envía el TAG del club deseado, puedes encontrarlo en el club (Ejemplo: *${usedPrefix}${command} #82LJGUP2G*).`);

        const res = await fetchBrawl(`clubs/%23${tag}`);
        if (res.status === 404) return m.reply('*[ ⚠️ ] Club no encontrado.* Verifica el TAG, puedes encontrarlo en el club (Ejemplo: *#82LJGUP2G*).');
        if (res.status === 401 || res.status === 403) return m.reply('*[ ❌ ] Token de Brawl Stars inválido o sin configurar.*');
        if (res.status !== 200) return m.reply('*[ ❌ ] No se pudo conectar con Brawl Stars en este momento.*');

        const c = res.data;
        const members = Array.isArray(c.members) ? c.members.length : 0;
        const desc = (c.description || 'Sin descripción').slice(0, 120);
        const tipo = CLUB_TYPE[c.type] || c.type || 'Desconocido';

        return m.reply(
          `╭─〔 *CLUB BRAWL STARS* 〕─┐\n` +
          `│ 🛡️ *Club:* ${c.name} (${c.tag})\n` +
          `│ 🏆 *Trofeos:* ${c.trophies}\n` +
          `│ 🎯 *Requeridos:* ${c.requiredTrophies}\n` +
          `│ 🔓 *Acceso:* ${tipo}\n` +
          `│ 👥 *Miembros:* ${members}/30\n` +
          `│ 📝 *Desc:* ${desc}\n` +
          `╰───────────────────────┘`
        );
      }
    } catch {
      return m.reply('*[ ❌ ] Error de red al consultar Brawl Stars.*');
    }
  }
};
