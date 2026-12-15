import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  jidNormalizedUser
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';
import './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sessionFolder = path.join(__dirname, global.authFile || 'MysticSession');
const dbFile = path.join(__dirname, 'database.json');
const pluginsFolder = path.join(__dirname, 'plugins');

const logger = pino({ level: 'silent' });
const groupCache = new Map();
const MAX_GROUP_CACHE = 40;
let retryCount = 0;

global.cleanId = (jid) => {
  if (!jid || typeof jid !== 'string') return '';
  return jidNormalizedUser(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
};

global.getTargetUser = (m, args) => {
  if (m.mentionedJid?.length > 0) return m.mentionedJid[0];
  if (m.quotedSender) return m.quotedSender;
  if (args?.[0]) {
    const num = args[0].replace(/\D/g, '');
    if (num.length >= 7) return num + '@s.whatsapp.net';
  }
  return null;
};

global.db = {
  chats: {},
  users: {},
  settings: { self: false, antiprivado: false, gconly: false, pconly: false }
};

if (fs.existsSync(dbFile)) {
  try {
    const loaded = JSON.parse(fs.readFileSync(dbFile, 'utf-8'));
    global.db = { ...global.db, ...loaded };
  } catch {}
}

let dbTimeout = null;
const writeDBSync = () => {
  try {
    for (const [uid, udata] of Object.entries(global.db.users)) {
      if (!udata?.warn && !udata?.banned) delete global.db.users[uid];
    }
    const tmp = dbFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(global.db));
    fs.renameSync(tmp, dbFile);
  } catch {}
};

global.saveDB = () => {
  if (dbTimeout) return;
  dbTimeout = setTimeout(() => {
    dbTimeout = null;
    writeDBSync();
  }, 5000);
};

const shutdown = () => {
  if (dbTimeout) clearTimeout(dbTimeout);
  writeDBSync();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
export const limpiarSesion = (force = false) => {
  let borrados = 0;
  try {
    if (!fs.existsSync(sessionFolder)) return 0;
    const now = Date.now();
    for (const file of fs.readdirSync(sessionFolder)) {
      if (file === 'creds.json') continue;
      if (file.startsWith('pre-key-') || file.startsWith('sender-key-')) {
        const fullPath = path.join(sessionFolder, file);
        if (force || now - fs.statSync(fullPath).mtimeMs > 43200000) {
          fs.unlinkSync(fullPath);
          borrados++;
        }
      }
    }
  } catch {}
  return borrados;
};
setInterval(() => limpiarSesion(false), 43200000);

global.getGroupMetadata = async (conn, jid) => {
  const cached = groupCache.get(jid);
  if (cached && Date.now() - cached.time < 300000) return cached.data;
  try {
    const data = await conn.groupMetadata(jid);
    if (groupCache.size >= MAX_GROUP_CACHE) {
      groupCache.delete(groupCache.keys().next().value);
    }
    groupCache.set(jid, { data, time: Date.now() });
    return data;
  } catch {
    return null;
  }
};
global.invalidateGroupCache = (jid) => groupCache.delete(jid);

const plugins = new Map();
const loadPlugins = async () => {
  plugins.clear();
  if (!fs.existsSync(pluginsFolder)) fs.mkdirSync(pluginsFolder);
  for (const file of fs.readdirSync(pluginsFolder).filter((f) => f.endsWith('.js'))) {
    try {
      const mod = await import(`file://${path.join(pluginsFolder, file)}?v=${Date.now()}`);
      if (mod.default) plugins.set(file, mod.default);
    } catch (e) {
      console.error(`Error cargando plugin ${file}:`, e.message);
    }
  }
};
global.reloadPlugins = loadPlugins;

const question = (text) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(text, (ans) => { rl.close(); res(ans); }));
};

const unwrapMsg = (msg) => {
  const m = msg?.message;
  return m?.protocolMessage?.editedMessage || m || null;
};

const getText = (msg) => {
  const m = unwrapMsg(msg);
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    m.templateButtonReplyMessage?.selectedId ||
    ''
  );
};

const ownerNums = new Set(
  (global.owner || []).map((o) => (Array.isArray(o) ? o[0] : o).replace(/\D/g, ''))
);

async function startBot() {
  if (!plugins.size) await loadPlugins();
  const { state, saveCreds } = await useMultiFileAuthState(sessionFolder);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({
    version: new Array(2, 3000, 1042626022)
  }));

  const conn = makeWASocket({
    version,
    logger,
    printQRInTerminal: false,
    browser: Browsers.macOS('Chrome'),
    auth: state,
    fireInitQueries: true,
    keepAliveIntervalMs: 25000,
    generateHighQualityLinkPreview: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
    cachedGroupMetadata: async (jid) => groupCache.get(jid)?.data
  });

  if (!conn.authState.creds.registered) {
    let phoneNumber = (global.botNumber || '').replace(/\D/g, '');
    if (!phoneNumber) {
      phoneNumber = (await question('Ingresa el número del bot (ej. 5210000000000): ')).replace(/\D/g, '');
    }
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
      console.log(`✅ ${global.wm || 'TheMystic-Bot-MD-Lite'} conectado correctamente.`);
    } else if (connection === 'close') {
      conn.ev.removeAllListeners();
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
      groupCache.delete(update.id);
      if (!global.db.chats[update.id]?.detect) continue;
      try {
        const { jids, tags } = await getAdminMentions(update.id);
        const footer = tags ? `\n\n🛡️ *Admins:* ${tags}` : '';
        if (update.subject) {
          await conn.sendMessage(update.id, { text: `📝 *Nombre del grupo actualizado a:*\n${update.subject}${footer}`, mentions: jids });
        }
        if (update.desc !== undefined) {
          await conn.sendMessage(update.id, { text: `📄 *Descripción del grupo actualizada:*\n${update.desc || '(Sin descripción)'}${footer}`, mentions: jids });
        }
        if (update.announce !== undefined) {
          const stateMsg = update.announce ? '🔒 *Grupo cerrado:* Solo administradores pueden escribir.' : '🔓 *Grupo abierto:* Todos los miembros pueden escribir.';
          await conn.sendMessage(update.id, { text: `${stateMsg}${footer}`, mentions: jids });
        }
      } catch {}
    }
  });

  conn.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (!id || !participants?.length) return;
    groupCache.delete(id);
    if (!global.db.chats[id]?.detect) return;
    try {
      const { jids, tags } = await getAdminMentions(id);
      const footer = tags ? `\n\n🛡️ *Admins:* ${tags}` : '';
      for (const p of participants) {
        const num = global.cleanId(p);
        if (!num) continue;
        const allMentions = [...new Set([...jids, p])];
        if (action === 'promote') {
          await conn.sendMessage(id, { text: `👑 @${num} ahora es administrador del grupo.${footer}`, mentions: allMentions });
        } else if (action === 'demote') {
          await conn.sendMessage(id, { text: `📉 @${num} ya no es administrador del grupo.${footer}`, mentions: allMentions });
        }
      }
    } catch {}
  });
  conn.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      if (!msg.message || msg.key.remoteJid === 'status@broadcast') continue;

      const receivedAt = performance.now();
      const chatJid = msg.key.remoteJid;
      const isGroup = chatJid.endsWith('@g.us');
      const sender = msg.key.fromMe
        ? jidNormalizedUser(conn.user.id)
        : jidNormalizedUser(isGroup ? msg.key.participant : chatJid);
      if (!sender) continue;

      const senderNum = global.cleanId(sender);
      const realJid = msg.key.participantAlt || msg.key.remoteJidAlt || sender;
      const realNum = global.cleanId(realJid);
      const isOwner = msg.key.fromMe || ownerNums.has(senderNum) || ownerNums.has(realNum);

      const chat = (global.db.chats[chatJid] ||= {
        isBanned: false, antilink: false, antilink2: false, allowbrawl: false, detect: false, antitoxic: false, modoadmin: false
      });
      const user = (global.db.users[senderNum] ||= { warn: 0, banned: false });
      const settings = global.db.settings;

      if (settings.self && !isOwner) continue;
      if (!isGroup && settings.antiprivado && !isOwner) continue;
      if (isGroup && settings.pconly && !isOwner) continue;
      if (!isGroup && settings.gconly && !isOwner) continue;
      if (user.banned && !isOwner) continue;

      const body = getText(msg);
      const rawMsg = unwrapMsg(msg);
      const contextInfo =
        rawMsg?.extendedTextMessage?.contextInfo ||
        rawMsg?.imageMessage?.contextInfo ||
        rawMsg?.videoMessage?.contextInfo ||
        {};

      let groupMetadata = null;
      let isAdmin = false;
      let isBotAdmin = false;

      if (isGroup) {
        groupMetadata = await global.getGroupMetadata(conn, chatJid);
        if (groupMetadata?.participants) {
          const botNum = global.cleanId(conn.user.id);
          const botLid = conn.user.lid ? global.cleanId(conn.user.lid) : '';
          for (const p of groupMetadata.participants) {
            if (p.admin !== 'admin' && p.admin !== 'superadmin') continue;
            const pId = global.cleanId(p.id);
            const pLid = p.lid ? global.cleanId(p.lid) : '';
            if ((senderNum && (pId === senderNum || pLid === senderNum)) || (realNum && (pId === realNum || pLid === realNum))) {
              isAdmin = true;
            }
            if ((botNum && (pId === botNum || pLid === botNum)) || (botLid && (pId === botLid || pLid === botLid))) {
              isBotAdmin = true;
            }
          }
        }
      }

      const m = {
        key: msg.key,
        message: msg.message,
        chat: chatJid,
        sender,
        senderNum,
        isGroup,
        fromMe: msg.key.fromMe,
        text: body,
        receivedAt,
        mentionedJid: contextInfo.mentionedJid || new Array(),
        quoted: contextInfo.quotedMessage ? {
          key: { remoteJid: chatJid, fromMe: false, id: contextInfo.stanzaId, participant: contextInfo.participant },
          message: contextInfo.quotedMessage
        } : null,
        quotedSender: contextInfo.participant ? jidNormalizedUser(contextInfo.participant) : null,
        reply: (text, options = {}) => conn.sendMessage(chatJid, { text, ...options }, { quoted: msg })
      };

      const ctx = {
        conn,
        isOwner,
        isAdmin,
        isBotAdmin,
        groupMetadata,
        chat,
        user,
        settings,
        getGroupMeta: (jid) => global.getGroupMetadata(conn, jid),
        clearGroupCache: global.invalidateGroupCache
      };

      let blocked = false;
      for (const plugin of plugins.values()) {
        if (typeof plugin.before === 'function') {
          try {
            if ((await plugin.before(m, ctx)) === true) { blocked = true; break; }
          } catch {}
        }
      }
      if (blocked) continue;
      if (chat.isBanned && !isOwner) continue;
      if (isGroup && chat.modoadmin && !isAdmin && !isOwner) continue;
      if (!body) continue;

      const prefixMatch = global.prefix.exec(body);
      if (!prefixMatch) continue;

      const usedPrefix = prefixMatch[0];
      const [rawCmd, ...args] = body.slice(usedPrefix.length).trim().split(/\s+/);
      const command = (rawCmd || '').toLowerCase();
      if (!command) continue;
      const text = args.join(' ');

      for (const plugin of plugins.values()) {
        if (!plugin.command) continue;
        const match = plugin.command instanceof RegExp
          ? plugin.command.test(command)
          : Array.isArray(plugin.command)
            ? plugin.command.includes(command)
            : plugin.command === command;
        if (!match) continue;

        if ((plugin.rowner || plugin.owner) && !isOwner) {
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
          await m.reply('⚠️ Este comando es solo para administradores del grupo.');
          break;
        }
        if (plugin.botAdmin && !isBotAdmin) {
          await m.reply('⚠️ Necesito ser administrador del grupo para ejecutar este comando.');
          break;
        }

        try {
          const isObj = typeof plugin.run === 'function';
          const payload = { ...ctx, m, chat: chatJid, sender, isGroup, reply: m.reply, receivedAt, usedPrefix, command, args, text };
          await (isObj ? plugin.run(payload) : plugin(m, payload));
          global.saveDB();
        } catch (err) {
          console.error(`Error en comando ${command}:`, err.message);
        }
        break;
      }
    }
  });
}

startBot();
