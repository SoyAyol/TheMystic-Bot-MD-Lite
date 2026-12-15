import './config.js';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const logger = pino({ level: 'silent' });
const SESSION_DIR = path.join(__dirname, 'MysticSession');

global.cleanId = (jid) => (jid || '').split(':')[0].split('@')[0].replace(/[^0-9]/g, '');

global.getTargetUser = (m, text) => {
  const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  if (mentioned) return mentioned;
  const quoted = m.message?.extendedTextMessage?.contextInfo?.participant;
  if (quoted) return quoted;
  const num = (text || '').replace(/[^0-9]/g, '');
  return num.length >= 7 ? `${num}@s.whatsapp.net` : null;
};

const DB_PATH = path.join(__dirname, 'database.json');
const DB_TMP_PATH = path.join(__dirname, 'database.json.tmp');

const loadDB = () => {
  try {
    if (fs.existsSync(DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
      return {
        users: parsed.users || {},
        chats: parsed.chats || {},
        settings: parsed.settings || {},
      };
    }
  } catch (e) {
    console.error('Error cargando database.json:', e.message);
  }
  return { users: {}, chats: {}, settings: {} };
};

global.db = loadDB();

const cleanEmptyUsers = () => {
  if (!global.db?.users) return;
  for (const [jid, u] of Object.entries(global.db.users)) {
    if (!u || typeof u !== 'object') {
      delete global.db.users[jid];
      continue;
    }
    const isDefault =
      (!u.exp || u.exp === 0) &&
      (!u.limit || u.limit === 10) &&
      (!u.money || u.money === 0) &&
      (!u.warn || u.warn === 0) &&
      !u.banned &&
      !u.registered &&
      (!u.name || u.name === '');
    if (isDefault) delete global.db.users[jid];
  }
};

let dbDirty = false;
let saveTimer = null;

const writeDBSync = () => {
  if (!dbDirty) return;
  try {
    cleanEmptyUsers();
    fs.writeFileSync(DB_TMP_PATH, JSON.stringify(global.db, null, 2));
    fs.renameSync(DB_TMP_PATH, DB_PATH);
    dbDirty = false;
  } catch (e) {
    console.error('Error guardando database.json:', e.message);
  }
};

global.saveDB = () => {
  dbDirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeDBSync();
  }, 5000);
};

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (saveTimer) clearTimeout(saveTimer);
    writeDBSync();
    process.exit(0);
  });
}

const groupCache = new Map();
const GROUP_CACHE_TTL = 5 * 60 * 1000;

global.getGroupMetadata = async (conn, jid) => {
  const cached = groupCache.get(jid);
  if (cached && Date.now() - cached.ts < GROUP_CACHE_TTL) return cached.data;
  try {
    const data = await conn.groupMetadata(jid);
    groupCache.set(jid, { data, ts: Date.now() });
    return data;
  } catch {
    return cached?.data || null;
  }
};

global.invalidateGroupCache = (jid) => groupCache.delete(jid);

export const limpiarSesion = (force = false) => {
  if (!fs.existsSync(SESSION_DIR)) return 0;
  let count = 0;
  for (const file of fs.readdirSync(SESSION_DIR)) {
    if (file === 'creds.json') continue;
    if (force || file.startsWith('pre-key-') || file.startsWith('sender-key-')) {
      try {
        fs.unlinkSync(path.join(SESSION_DIR, file));
        count++;
      } catch {}
    }
  }
  return count;
};

const plugins = new Map();
const loadPlugins = async () => {
  if (plugins.size > 0) return;
  const pluginsDir = path.join(__dirname, 'plugins');
  if (!fs.existsSync(pluginsDir)) return;
  for (const file of fs.readdirSync(pluginsDir).filter((f) => f.endsWith('.js'))) {
    try {
      const mod = await import(pathToFileURL(path.join(pluginsDir, file)).href);
      const plugin = mod.default;
      if (plugin) plugins.set(file, plugin);
    } catch (e) {
      console.error(`Error cargando plugin ${file}:`, e.message);
    }
  }
  console.log(`✅ ${plugins.size} plugins cargados correctamente.`);
};

const askQuestion = (q) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });

let activeSock = null;
let retryCount = 0;

async function startBot() {
  await loadPlugins();

  if (activeSock) {
    try {
      activeSock.ev.removeAllListeners();
      activeSock.ws?.close();
    } catch {}
  }

  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
  const { version } = await fetchLatestBaileysVersion();

  const usePairing = process.argv.includes('--pairing-code') || process.env.PAIRING_NUMBER;
  let phoneNumber = (process.env.PAIRING_NUMBER || '').replace(/[^0-9]/g, '');

  if (usePairing && !state.creds.registered && !phoneNumber) {
    phoneNumber = (await askQuestion('📱 Ingresa tu número de WhatsApp (ej. 521234567890): ')).replace(/[^0-9]/g, '');
  }

  const conn = makeWASocket({
    version,
    logger,
    printQRInTerminal: !usePairing,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    markOnlineOnConnect: false,
    generateHighQualityLinkPreview: false,
    syncFullHistory: false,
    getMessage: async () => undefined,
  });

  activeSock = conn;

  if (usePairing && !state.creds.registered && phoneNumber) {
    setTimeout(async () => {
      try {
        const code = await conn.requestPairingCode(phoneNumber);
        console.log(`\n🔑 CÓDIGO DE VINCULACIÓN: ${code?.match(/.{1,4}/g)?.join('-') || code}\n`);
      } catch (e) {
        console.error('Error al generar código:', e.message);
      }
    }, 3000);
  }

  conn.ev.on('creds.update', saveCreds);

  conn.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') {
      retryCount = 0;
      console.log('🤖 TheMystic-Bot-MD-Lite conectado y listo.');
    } else if (connection === 'close') {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        console.log('❌ Sesión cerrada. Borra la carpeta de sesión y vuelve a vincular.');
        process.exit(1);
      } else if (retryCount < 60) {
        retryCount++;
        setTimeout(startBot, Math.min(retryCount * 2000, 15000));
      } else {
        process.exit(1);
      }
    }
  });
  const getAdminMentions = async (groupId) => {
    const meta = await global.getGroupMetadata(conn, groupId);
    const admins = (meta?.participants || []).filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
    const jids = admins.map((a) => a.id);
    const tags = admins.map((a) => `@${global.cleanId(a.id)}`).join(' ');
    return { jids, tags };
  };

  conn.ev.on('groups.update', async (updates) => {
    for (const update of updates) {
      if (!update.id) continue;
      global.invalidateGroupCache(update.id);
      const chat = global.db.chats[update.id];
      if (!chat?.detect) continue;

      const { jids, tags } = await getAdminMentions(update.id);
      const actor = update.author ? `@${global.cleanId(update.author)}` : 'Un administrador';
      const mentions = [...new Set([...jids, ...(update.author ? [update.author] : [])])];

      let msgText = '';
      if (update.subject) msgText = `📝 ${actor} cambió el nombre del grupo a:\n*${update.subject}*`;
      else if (update.desc !== undefined) msgText = `📄 ${actor} actualizó la descripción del grupo.`;
      else if (update.announce !== undefined)
        msgText = update.announce ? `🔒 ${actor} cerró el grupo (solo admins).` : `🔓 ${actor} abrió el grupo para todos.`;
      else if (update.restrict !== undefined)
        msgText = update.restrict
          ? `⚙️ ${actor} restringió la edición de info del grupo.`
          : `⚙️ ${actor} permitió editar la info del grupo.`;

      if (msgText) {
        await conn
          .sendMessage(update.id, {
            text: `${msgText}${tags ? `\n\n👮 Admins: ${tags}` : ''}`,
            mentions,
          })
          .catch(() => {});
      }
    }
  });

  conn.ev.on('group-participants.update', async ({ id, participants, action, author }) => {
    global.invalidateGroupCache(id);
    const chat = global.db.chats[id];
    if (!chat?.detect) return;

    const { jids, tags } = await getAdminMentions(id);
    const actor = author ? `@${global.cleanId(author)}` : 'Un administrador';

    for (const user of participants) {
      const userTag = `@${global.cleanId(user)}`;
      const mentions = [...new Set([...jids, user, ...(author ? [author] : [])])];
      let msgText = '';

      if (action === 'promote') msgText = `⬆️ ${actor} ascendió a admin a ${userTag}.`;
      else if (action === 'demote') msgText = `⬇️ ${actor} quitó admin a ${userTag}.`;
      else if (action === 'remove' && author && author !== user) msgText = `👢 ${actor} eliminó a ${userTag} del grupo.`;

      if (msgText) {
        await conn
          .sendMessage(id, {
            text: `${msgText}${tags ? `\n\n👮 Admins: ${tags}` : ''}`,
            mentions,
          })
          .catch(() => {});
      }
    }
  });

  conn.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message) continue;
      if (msg.key.remoteJid === 'status@broadcast') continue;

      const receivedAt = performance.now();
      const from = msg.key.remoteJid;
      const isGroup = from.endsWith('@g.us');
      const sender = isGroup ? msg.key.participant || from : from;

      const normPhone = (n) => {
        if (!n) return '';
        if (n.startsWith('521') && n.length === 13) return '52' + n.slice(3);
        if (n.startsWith('571') && n.length === 13) return '57' + n.slice(3);
        return n;
      };
      const ownerNums = new Set(
        (global.owner || []).map((v) => normPhone(global.cleanId(Array.isArray(v) ? v[0] : v))).filter(Boolean)
      );
      const botNum = normPhone(global.cleanId(conn.user?.id));
      const botLid = global.cleanId(conn.user?.lid);
      const senderNum = normPhone(global.cleanId(sender));
      const realJid = msg.key.participantAlt || msg.key.remoteJidAlt || sender;
      const realNum = normPhone(global.cleanId(realJid));
      const isOwner =
        msg.key.fromMe ||
        (botNum && (senderNum === botNum || realNum === botNum)) ||
        (botLid && (senderNum === botLid || realNum === botLid)) ||
        ownerNums.has(senderNum) ||
        ownerNums.has(realNum);

      if (global.opts.self && !isOwner) continue;
      if (global.opts.gconly && !isGroup && !isOwner) continue;
      if (global.opts.pconly && isGroup && !isOwner) continue;
      const body =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        msg.message.videoMessage?.caption ||
        msg.message.buttonsResponseMessage?.selectedButtonId ||
        msg.message.listResponseMessage?.singleSelectReply?.selectedRowId ||
        '';

      if (!global.db.users[sender]) {
        global.db.users[sender] = {
          exp: 0,
          limit: 10,
          money: 0,
          warn: 0,
          banned: false,
          registered: false,
          name: msg.pushName || '',
        };
        global.saveDB();
      }
      if (isGroup && !global.db.chats[from]) {
        global.db.chats[from] = {
          isBanned: false,
          antilink: false,
          antilink2: false,
          allowbrawl: false,
          detect: false,
          antitoxic: false,
          modoadmin: false,
        };
        global.saveDB();
      }

      const user = global.db.users[sender];
      const chat = isGroup ? global.db.chats[from] : {};

      if (global.opts.antiprivado && !isGroup && !isOwner && !msg.key.fromMe) {
        await conn.updateBlockStatus(sender, 'block').catch(() => {});
        continue;
      }

      let isAdmin = false;
      let isBotAdmin = false;
      let groupMetadata = null;

      if (isGroup) {
        groupMetadata = await global.getGroupMetadata(conn, from);
        const participants = groupMetadata?.participants || [];
        const rawBotNum = global.cleanId(conn.user?.id);
        const rawBotLid = global.cleanId(conn.user?.lid);
        const rawSenderNum = global.cleanId(sender);
        const rawRealNum = global.cleanId(realJid);

        for (const p of participants) {
          const pNum = global.cleanId(p.id);
          const adminFlag = p.admin === 'admin' || p.admin === 'superadmin';
          if (pNum === rawSenderNum || pNum === rawRealNum) isAdmin = adminFlag;
          if ((rawBotNum && pNum === rawBotNum) || (rawBotLid && pNum === rawBotLid)) isBotAdmin = adminFlag;
        }
      }

      const m = {
        key: msg.key,
        message: msg.message,
        chat: from,
        sender,
        pushName: msg.pushName || 'Usuario',
        text: body,
        isGroup,
        quoted: msg.message.extendedTextMessage?.contextInfo?.quotedMessage
          ? {
              key: {
                remoteJid: from,
                fromMe: false,
                id: msg.message.extendedTextMessage.contextInfo.stanzaId,
                participant: msg.message.extendedTextMessage.contextInfo.participant,
              },
              message: msg.message.extendedTextMessage.contextInfo.quotedMessage,
              sender: msg.message.extendedTextMessage.contextInfo.participant,
            }
          : null,
        reply: (txt, opts = {}) => conn.sendMessage(from, { text: txt, ...opts }, { quoted: msg }),
      };

      const ctx = {
        conn,
        m,
        text: body,
        args: [],
        command: '',
        usedPrefix: '',
        isOwner,
        isAdmin,
        isBotAdmin,
        groupMetadata,
        user,
        chat,
        sender,
        from,
        isGroup,
        receivedAt,
      };

      let blockedByBefore = false;
      for (const plugin of plugins.values()) {
        if (typeof plugin.before === 'function') {
          try {
            const stop = await plugin.before(m, ctx);
            if (stop === true) {
              blockedByBefore = true;
              break;
            }
          } catch (e) {
            console.error('Error en plugin.before:', e.message);
          }
        }
      }
      if (blockedByBefore) continue;

      const prefixMatch = global.prefix.exec(body);
      if (!prefixMatch) continue;

      const usedPrefix = prefixMatch[0];
      const withoutPrefix = body.slice(usedPrefix.length).trim();
      const [rawCmd, ...args] = withoutPrefix.split(/\s+/);
      const command = (rawCmd || '').toLowerCase();
      if (!command) continue;

      if (chat?.isBanned && !isOwner && command !== 'unbanchat') continue;
      if (user?.banned && !isOwner) continue;
      if (chat?.modoadmin && isGroup && !isAdmin && !isOwner) continue;

      ctx.command = command;
      ctx.usedPrefix = usedPrefix;
      ctx.args = args;
      ctx.text = args.join(' ');

      for (const plugin of plugins.values()) {
        const exec = typeof plugin === 'function' ? plugin : plugin.run;
        if (typeof exec !== 'function') continue;

        let match = false;
        if (plugin.command instanceof RegExp) match = plugin.command.test(command);
        else if (Array.isArray(plugin.command)) match = plugin.command.includes(command);
        else if (typeof plugin.command === 'string') match = plugin.command === command;

        if (!match) continue;

        if (plugin.owner && !isOwner) {
          await m.reply('⚠️ Este comando es exclusivo para el propietario.');
          break;
        }
        if (plugin.group && !isGroup) {
          await m.reply('⚠️ Este comando solo funciona en grupos.');
          break;
        }
        if (plugin.private && isGroup) {
          await m.reply('⚠️ Este comando solo funciona en chat privado.');
          break;
        }
        if (plugin.admin && !isAdmin && !isOwner) {
          await m.reply('⚠️ Este comando es exclusivo para administradores.');
          break;
        }
        if (plugin.botAdmin && !isBotAdmin) {
          await m.reply('⚠️ Necesito ser administrador del grupo para ejecutar esto.');
          break;
        }

        try {
          await exec(m, ctx);
        } catch (e) {
          console.error(`Error ejecutando comando .${command}:`, e);
          await m.reply(`❌ Ocurrió un error al ejecutar *.${command}*.`).catch(() => {});
        }
        break;
      }
    }
  });
}

startBot().catch((e) => {
  console.error('Error fatal al iniciar el bot:', e);
  process.exit(1);
});
