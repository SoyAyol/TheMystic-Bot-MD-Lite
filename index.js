import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  jidNormalizedUser,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath, pathToFileURL } from 'url';
import './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sessionFolder = path.join(__dirname, 'MysticSession');
const dbFile = path.join(__dirname, 'database.json');
const pluginsFolder = path.join(__dirname, 'plugins');

const logger = pino({ level: 'silent' });
const groupCache = new Map();
const MAX_GROUP_CACHE = 40;
let retryCount = 0;

global.cleanId = (jid) => {
  if (!jid || typeof jid !== 'string') return '';
  return jidNormalizedUser(jid).split('@')[0].replace(/\D/g, '');
};

global.getTargetUser = (m, args) => {
  if (m.mentionedJid?.length > 0) return m.mentionedJid[0];
  if (m.quoted?.sender) return m.quoted.sender;
  if (args?.[0]) {
    const num = args[0].replace(/\D/g, '');
    if (num.length >= 7) return `${num}@s.whatsapp.net`;
  }
  return null;
};

global.db = {
  chats: {},
  users: {},
  settings: { self: false, antiprivado: false, gconly: false, pconly: false },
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
    const files = fs.readdirSync(sessionFolder);
    for (const file of files) {
            if (file === 'creds.json' || file.startsWith('lid-mapping-')) continue;
      if (force || file.startsWith('pre-key-') || file.startsWith('sender-key-')) {
        try {
          const fullPath = path.join(sessionFolder, file);
          if (force || fs.statSync(fullPath).mtimeMs < Date.now() - 43200000) {
            fs.unlinkSync(fullPath);
            borrados++;
          }
        } catch {}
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
    return cached?.data || null;
  }
};

global.invalidateGroupCache = (jid) => groupCache.delete(jid);

const plugins = new Map();
const loadPlugins = async () => {
  plugins.clear();
  if (!fs.existsSync(pluginsFolder)) return;
  const files = fs.readdirSync(pluginsFolder).filter((f) => f.endsWith('.js'));
  for (const file of files) {
    try {
      const mod = await import(`${pathToFileURL(path.join(pluginsFolder, file)).href}?t=${Date.now()}`);
      if (mod.default) plugins.set(file, mod.default);
    } catch (e) {
      console.error(`Error cargando plugin ${file}:`, e.message);
    }
  }
};

global.reloadPlugins = loadPlugins;

const question = (text) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(text, (ans) => { rl.close(); resolve(ans); }));
};

const unwrapMsg = (msg) => {
  let m = msg?.message;
  while (m?.ephemeralMessage || m?.viewOnceMessage || m?.viewOnceMessageV2) {
    m = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2).message;
  }
  return m;
};

const getText = (msg) => {
  const m = unwrapMsg(msg);
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    m.templateButtonReplyMessage?.selectedId ||
    ''
  );
};
const normPhone = (n) => {
  if (!n) return '';
  if (n.startsWith('521') && n.length === 13) return '52' + n.slice(3);
  if (n.startsWith('571') && n.length === 13) return '57' + n.slice(3);
  return n;
};

const resolveLidToNum = async (conn, jid) => {
  if (!jid || !jid.endsWith('@lid')) return '';
  try {
    const pn = await conn.signalRepository?.lidMapping?.getPNForLID?.(jid);
    if (pn) return normPhone(global.cleanId(pn));
  } catch {}
  return '';
};

const ownerNums = new Set(
  (global.owner || []).map((v) => normPhone(global.cleanId(Array.isArray(v) ? v[0] : v))).filter(Boolean)
);

async function startBot() {
  if (!plugins.size) await loadPlugins();
  const { state, saveCreds } = await useMultiFileAuthState(sessionFolder);
  const { version } = await Promise.race([
    fetchLatestBaileysVersion(),
    new Promise((res) => setTimeout(() => res({ version: [2, 3000, 1024822828] }), 3000)),
  ]);

  const conn = makeWASocket({
    version,
    logger,
    printQRInTerminal: false,
    browser: Browsers.macOS('Chrome'),
    auth: state,
    fireInitQueries: true,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    shouldSyncHistoryMessage: () => false,
    markOnlineOnConnect: false,
    cachedGroupMetadata: async (jid) => groupCache.get(jid)?.data,
  });

  if (!conn.authState.creds.registered) {
    let phoneNumber = (global.botNumber || '').replace(/\D/g, '');
    if (!phoneNumber || phoneNumber === '5210000000000') {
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
      console.log('[ ✅ ] TheMystic-Bot-MD-Lite conectado éxitosamente.');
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

  conn.ev.on('groups.update', async (updates) => {
    for (const update of updates) {
      if (!update.id) continue;
      groupCache.delete(update.id);
      if (!global.db.chats[update.id]?.detect) continue;
      try {
        if (update.subject) {
          await conn.sendMessage(update.id, { text: `📝 *Nombre del grupo actualizado a:*\n${update.subject}` });
        } else if (update.desc !== undefined) {
          await conn.sendMessage(update.id, { text: `📄 *Descripción del grupo actualizada.*` });
        } else if (update.announce !== undefined) {
          await conn.sendMessage(update.id, {
            text: update.announce ? '🔒 *Grupo cerrado.* Solo administradores pueden escribir.' : '🔓 *Grupo abierto.* Todos los miembros pueden escribir.',
          });
        }
      } catch {}
    }
  });

  conn.ev.on('group-participants.update', async ({ id, participants, action }) => {
    groupCache.delete(id);
    if (!global.db.chats[id]?.detect) return;
    try {
      for (const p of participants) {
        const num = global.cleanId(p);
        const tag = `@${num}`;
        if (action === 'promote') {
          await conn.sendMessage(id, { text: `👑 ${tag} ahora es administrador del grupo.`, mentions: [p] });
        } else if (action === 'demote') {
          await conn.sendMessage(id, { text: `📉 ${tag} dejó de ser administrador del grupo.`, mentions: [p] });
        }
      }
    } catch {}
  });

  conn.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      if (!msg.message) continue;
      if (msg.key?.remoteJid === 'status@broadcast') continue;

      const receivedAt = performance.now();
      const chatId = msg.key.remoteJid;
      const isGroup = chatId.endsWith('@g.us');
      const sender = msg.key.fromMe
        ? jidNormalizedUser(conn.user.id)
        : isGroup
        ? jidNormalizedUser(msg.key.participant)
        : jidNormalizedUser(chatId);

            const senderNum = normPhone(global.cleanId(sender));
      const realJid = msg.key.participantAlt || msg.key.remoteJidAlt || sender;
      const realNum = normPhone(global.cleanId(realJid));
      const botNormNum = normPhone(global.cleanId(conn.user?.id));
      const botRawLid = global.cleanId(conn.user?.lid);

      const mappedSenderNum = sender.endsWith('@lid') ? await resolveLidToNum(conn, sender) : '';
      const mappedRealNum = realJid.endsWith('@lid') ? await resolveLidToNum(conn, realJid) : '';

      let isOwner =
        msg.key.fromMe ||
        (botNormNum && [senderNum, realNum, mappedSenderNum, mappedRealNum].includes(botNormNum)) ||
        (botRawLid && (senderNum === botRawLid || realNum === botRawLid)) ||
        [senderNum, realNum, mappedSenderNum, mappedRealNum].some((n) => n && ownerNums.has(n));

      const chat = (global.db.chats[chatId] ||= {
        isBanned: false,
        antilink: false,
        antilink2: false,
        allowbrawl: false,
        detect: false,
        antitoxic: false,
        modoadmin: false,
      });
      const user = (global.db.users[sender] ||= { warn: 0, banned: false });
      const settings = global.db.settings;

      let groupMetadata = null;
      if (isGroup) {
        groupMetadata = await global.getGroupMetadata(conn, chatId);
        const checkGroupOwner = (meta) => {
          if (!meta?.participants) return false;
          const rawS = global.cleanId(sender);
          const rawR = global.cleanId(realJid);
          const pObj = meta.participants.find(
            (p) =>
              (rawS && (global.cleanId(p.id) === rawS || global.cleanId(p.lid) === rawS)) ||
              (rawR && (global.cleanId(p.id) === rawR || global.cleanId(p.lid) === rawR))
          );
          if (!pObj) return false;
          return [pObj.jid, pObj.phoneNumber, pObj.id]
            .map((x) => normPhone(global.cleanId(x)))
            .some((num) => num && ownerNums.has(num));
        };

        if (!isOwner && groupMetadata) {
          isOwner = checkGroupOwner(groupMetadata);
          if (!isOwner) {
            global.invalidateGroupCache(chatId);
            groupMetadata = await global.getGroupMetadata(conn, chatId);
            isOwner = checkGroupOwner(groupMetadata);
          }
        }
      }

      if (settings.self && !isOwner) continue;
      if (!isGroup && settings.antiprivado && !isOwner) continue;
      if (!isGroup && settings.gconly && !isOwner) continue;
      if (isGroup && settings.pconly && !isOwner) continue;
      if (user.banned && !isOwner) continue;
      const body = getText(msg);
      const rawMsg = unwrapMsg(msg);
      const contextInfo =
        rawMsg?.extendedTextMessage?.contextInfo ||
        rawMsg?.imageMessage?.contextInfo ||
        rawMsg?.videoMessage?.contextInfo ||
        {};

let isAdmin = false;
      let isBotAdmin = false;

      if (isGroup && groupMetadata?.participants) {
        const botNum = global.cleanId(conn.user?.id);
        const botLid = global.cleanId(conn.user?.lid);
        const rawSender = global.cleanId(sender);
        const rawReal = global.cleanId(realJid);

        for (const p of groupMetadata.participants) {
          if (p.admin !== 'admin' && p.admin !== 'superadmin') continue;
          const pId = global.cleanId(p.id);
          const pLid = global.cleanId(p.lid);
          const pJid = global.cleanId(p.jid);

          if (
            (rawSender && (pId === rawSender || pLid === rawSender || pJid === rawSender)) ||
            (rawReal && (pId === rawReal || pLid === rawReal || pJid === rawReal))
          ) {
            isAdmin = true;
          }
          if (
            (botNum && (pId === botNum || pLid === botNum || pJid === botNum)) ||
            (botLid && (pId === botLid || pLid === botLid || pJid === botLid))
          ) {
            isBotAdmin = true;
          }
        }
      }

      const m = {
        key: msg.key,
        message: msg.message,
        chat: chatId,
        sender,
        pushName: msg.pushName || '',
        fromMe: msg.key.fromMe,
        text: body,
        isGroup,
        receivedAt,
        mentionedJid: contextInfo.mentionedJid || [],
        quoted: contextInfo.quotedMessage
          ? {
              key: {
                remoteJid: chatId,
                fromMe: false,
                id: contextInfo.stanzaId,
                participant: contextInfo.participant,
              },
              message: contextInfo.quotedMessage,
              sender: jidNormalizedUser(contextInfo.participant),
            }
          : null,
        reply: (text, options = {}) => conn.sendMessage(chatId, { text, ...options }, { quoted: msg }),
      };

      const ctx = {
        conn,
        m,
        isOwner,
        isAdmin,
        isBotAdmin,
        groupMetadata,
        chat,
        user,
        settings,
        getGroupMetadata: (jid) => global.getGroupMetadata(conn, jid),
        cleanId: global.cleanId,
        getTargetUser: global.getTargetUser,
      };

      let blocked = false;
      for (const plugin of plugins.values()) {
        if (typeof plugin.before === 'function') {
          try {
            if ((await plugin.before(m, ctx)) === true) {
              blocked = true;
              break;
            }
          } catch {}
        }
      }
      if (blocked) continue;

      if (chat.isBanned && !isOwner) continue;
      if (isGroup && chat.modoadmin && !isAdmin && !isOwner) continue;

      const prefixMatch = global.prefix.exec(body);
      if (!prefixMatch) continue;

      const usedPrefix = prefixMatch[0];
      const withoutPrefix = body.slice(usedPrefix.length).trim();
      const [rawCmd, ...args] = withoutPrefix.split(/\s+/);
      const command = (rawCmd || '').toLowerCase();
      if (!command) continue;

      for (const plugin of plugins.values()) {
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
          await m.reply('⚠️ Este comando es exclusivo para administradores del grupo.');
          break;
        }
        if (plugin.botAdmin && !isBotAdmin) {
          await m.reply('⚠️ Necesito ser administrador del grupo para ejecutar este comando.');
          break;
        }

        try {
          if (command !== 'ping') {
            await conn.sendPresenceUpdate('composing', chatId).catch(() => {});
            await new Promise((r) => setTimeout(r, 600 + Math.floor(Math.random() * 600)));
          }
          const exec = typeof plugin === 'function' ? plugin : plugin.run;
          await exec(m, { ...ctx, args, text: args.join(' '), command, usedPrefix });
        } catch (err) {
          console.error(`Error en comando ${command}:`, err.message);
        }
        break;
      }
    }
  });
}

startBot();
