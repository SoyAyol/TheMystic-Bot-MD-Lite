const linkRegex1 = /(chat\.whatsapp\.com\/[a-zA-Z0-9]{15,30})/i;
const linkRegex2 = /(https?:\/\/[^\s]+)/i;
const brawlLinkRegex = /https?:\/\/(?:play\.brawlstars\.com|link\.brawlstars\.com|brawlstars\.onelink\.me|link-staging\.brawlstars\.com)(?:\/[^\s]*)?/gi;
const toxicRegex = /\b(puto|puta|pendejo|pendeja|idiota|imbecil|imbécil|estupido|estúpido|cabron|cabrón|verga|chinga|mierda|culero|culera|zorra|maricon|maricón|joto|perra)\b/i;
const TOGGLES = new Array('antilink', 'antilink2', 'allowbrawl', 'detect', 'antitoxic', 'modoadmin');

const handler = async (m, { conn, usedPrefix, command, args, text, isOwner, isAdmin, isBotAdmin, groupMetadata, chat, clearGroupCache }) => {
  if (!m.isGroup) return m.reply('⚠️ Este comando solo funciona en grupos.');
  const cmd = command.toLowerCase();
  if (cmd !== 'listwarn' && cmd !== 'link' && !isAdmin && !isOwner) {
    return m.reply('⚠️ Solo administradores pueden usar este comando.');
  }

  if (cmd === 'tagall') {
    const participants = groupMetadata?.participants || new Array();
    const mentions = participants.map((p) => p.id);
    const list = participants.map((p) => `▫️ @${global.cleanId(p.id)}`).join('\n');
    const header = text ? `📢 *MENSAJE:* ${text}\n\n` : '📢 *INVOCACIÓN GENERAL*\n\n';
    return conn.sendMessage(m.chat, { text: `${header}${list}`, mentions }, { quoted: m });
  }

  if (cmd === 'hidetag') {
    const mentions = (groupMetadata?.participants || new Array()).map((p) => p.id);
    const msgText = text || m.quoted?.message?.conversation || m.quoted?.message?.extendedTextMessage?.text || '📢 Atención a todos.';
    return conn.sendMessage(m.chat, { text: msgText, mentions });
  }

  if (cmd === 'grupo') {
    if (!isBotAdmin) return m.reply('⚠️ Necesito ser administrador para abrir o cerrar el grupo.');
    const action = (args[0] || '').toLowerCase();
    if (action === 'abrir') {
      await conn.groupSettingUpdate(m.chat, 'not_announcement');
      return m.reply('🔓 *Grupo abierto.* Todos los participantes pueden enviar mensajes.');
    }
    if (action === 'cerrar') {
      await conn.groupSettingUpdate(m.chat, 'announcement');
      return m.reply('🔒 *Grupo cerrado.* Solo los administradores pueden enviar mensajes.');
    }
    return m.reply(`⚙️ Uso correcto:\n*${usedPrefix}grupo abrir*\n*${usedPrefix}grupo cerrar*`);
  }

  if (cmd === 'kick') {
    if (!isBotAdmin) return m.reply('⚠️ Necesito ser administrador para expulsar usuarios.');
    const target = global.getTargetUser(m, args);
    if (!target) return m.reply(`⚠️ Etiqueta, responde o escribe el número del usuario.\nEjemplo: *${usedPrefix}kick @usuario*`);
    const targetNum = global.cleanId(target);
    if (targetNum === global.cleanId(conn.user.id)) return m.reply('⚠️ No puedo expulsarme a mí mismo.');
    try {
      await conn.groupParticipantsUpdate(m.chat, new Array(target), 'remove');
      clearGroupCache(m.chat);
      return m.reply(`👢 @${targetNum} fue expulsado del grupo.`, { mentions: new Array(target) });
    } catch {
      return m.reply('❌ No se pudo expulsar al usuario.');
    }
  }

  if (cmd === 'promote' || cmd === 'demote') {
    const isPromote = cmd === 'promote';
    if (!isBotAdmin) return m.reply('⚠️ Necesito ser administrador para cambiar rangos.');
    const target = global.getTargetUser(m, args);
    if (!target) return m.reply(`⚠️ Etiqueta o responde al usuario.\nEjemplo: *${usedPrefix + cmd} @usuario*`);
    await conn.groupParticipantsUpdate(m.chat, new Array(target), cmd);
    clearGroupCache(m.chat);
    const label = isPromote ? '👑' : '📉';
    const desc = isPromote ? 'ahora es administrador.' : 'ya no es administrador.';
    return m.reply(`${label} @${global.cleanId(target)} ${desc}`, { mentions: new Array(target) });
  }
  if (cmd === 'warn') {
    const target = global.getTargetUser(m, args);
    if (!target) return m.reply(`⚠️ Etiqueta o responde al usuario.\nEjemplo: *${usedPrefix}warn @usuario*`);
    const targetNum = global.cleanId(target);
    const u = (global.db.users[targetNum] ||= { warn: 0, banned: false });
    u.warn += 1;
    if (u.warn >= 3) {
      u.warn = 0;
      if (isBotAdmin) {
        await conn.groupParticipantsUpdate(m.chat, new Array(target), 'remove');
        clearGroupCache(m.chat);
        return m.reply(`🚨 @${targetNum} alcanzó *3/3 advertencias* y fue expulsado del grupo.`, { mentions: new Array(target) });
      }
      return m.reply(`🚨 @${targetNum} alcanzó *3/3 advertencias*, pero no soy administrador para expulsarlo.`, { mentions: new Array(target) });
    }
    return m.reply(`⚠️ *ADVERTENCIA (${u.warn}/3)*\n👤 Usuario: @${targetNum}\n📝 Al llegar a 3 será expulsado.`, { mentions: new Array(target) });
  }

  if (cmd === 'unwarn') {
    const target = global.getTargetUser(m, args);
    if (!target) return m.reply('⚠️ Etiqueta o responde al usuario.');
    const targetNum = global.cleanId(target);
    if (!global.db.users[targetNum]?.warn) {
      return m.reply(`ℹ️ @${targetNum} no tiene advertencias registradas.`, { mentions: new Array(target) });
    }
    global.db.users[targetNum].warn -= 1;
    return m.reply(`✅ Se quitó 1 advertencia a @${targetNum}. Total actual: *${global.db.users[targetNum].warn}/3*.`, { mentions: new Array(target) });
  }

  if (cmd === 'listwarn') {
    const warned = new Array();
    const mentions = new Array();
    for (const p of groupMetadata?.participants || new Array()) {
      const num = global.cleanId(p.id);
      const w = global.db.users[num]?.warn || 0;
      if (w > 0) { warned.push(`▫️ @${num}: *${w}/3*`); mentions.push(p.id); }
    }
    if (!warned.length) return m.reply('✅ Ningún miembro de este grupo tiene advertencias.');
    return m.reply(`📋 *LISTA DE ADVERTENCIAS*\n\n${warned.join('\n')}`, { mentions });
  }

  if (cmd === 'link' || cmd === 'revoke') {
    if (!isBotAdmin) return m.reply('⚠️ Necesito ser administrador para gestionar el enlace.');
    const code = cmd === 'link' ? await conn.groupInviteCode(m.chat) : await conn.groupRevokeInvite(m.chat);
    const title = cmd === 'link' ? '🔗 *Enlace del grupo:*' : '🔄 *Enlace restablecido correctamente:*';
    return m.reply(`${title}\n${['https:/', 'https://whatsapp.com', code].join('/')}`);
  }

  if (cmd === 'setname' || cmd === 'setdesc') {
    if (!isBotAdmin) return m.reply('⚠️ Necesito ser administrador.');
    if (!text) return m.reply(`⚠️ Escribe el nuevo contenido.\nEjemplo: *${usedPrefix + cmd} Texto*`);
    if (cmd === 'setname') await conn.groupUpdateSubject(m.chat, text.slice(0, 100));
    else await conn.groupUpdateDescription(m.chat, text);
    clearGroupCache(m.chat);
    return m.reply(cmd === 'setname' ? '✅ Nombre del grupo actualizado.' : '✅ Descripción del grupo actualizada.');
  }

  if (cmd === 'del') {
    if (!m.quoted) return m.reply('⚠️ Responde al mensaje que deseas eliminar.');
    try { await conn.sendMessage(m.chat, { delete: m.quoted.key }); }
    catch { return m.reply('❌ No pude eliminar el mensaje (verifica que sea administrador).'); }
    return;
  }

  if (TOGGLES.includes(cmd)) {
    const chatData = (global.db.chats[m.chat] ||= {});
    const stateArg = (args[0] || '').toLowerCase();
    if (stateArg === 'on') {
      chatData[cmd] = true;
      return m.reply(`✅ Función *${cmd.toUpperCase()}* activada en este grupo.`);
    }
    if (stateArg === 'off') {
      chatData[cmd] = false;
      return m.reply(`❌ Función *${cmd.toUpperCase()}* desactivada en este grupo.`);
    }
    return m.reply(`ℹ️ Estado de *${cmd.toUpperCase()}*: ${chatData[cmd] ? '✅ Activado' : '❌ Desactivado'}\nUso: *${usedPrefix + cmd} on / off*`);
  }
};

handler.before = async (m, { conn, isOwner, isAdmin, isBotAdmin, clearGroupCache }) => {
  if (!m.isGroup || !m.text || m.fromMe || isOwner || isAdmin) return false;
  const chatData = (global.db.chats[m.chat] ||= {});
  const scanText = chatData.allowbrawl ? m.text.replace(brawlLinkRegex, '') : m.text;
  const hit1 = chatData.antilink && linkRegex1.test(scanText);
  const hit2 = !hit1 && chatData.antilink2 && linkRegex2.test(scanText);
  if (hit1 || hit2) {
    if (isBotAdmin) {
      await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {});
      await conn.groupParticipantsUpdate(m.chat, new Array(m.sender), 'remove').catch(() => {});
      clearGroupCache(m.chat);
      const tag = hit1 ? 'ANTILINK ACTIVADO' : 'ANTILINK 2 ACTIVADO';
      const why = hit1 ? 'enlaces de WhatsApp' : 'enlaces externos';
      await conn.sendMessage(m.chat, { text: `🚫 *${tag}*\n@${m.senderNum} fue expulsado por enviar ${why}.`, mentions: new Array(m.sender) });
    } else if (hit1) {
      await conn.sendMessage(m.chat, { text: `⚠️ @${m.senderNum} envió un enlace, pero necesito ser administrador para expulsarlo.`, mentions: new Array(m.sender) });
    }
    return true;
  }
  if (chatData.antitoxic && toxicRegex.test(m.text)) {
    if (isBotAdmin) await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {});
    const u = (global.db.users[m.senderNum] ||= { warn: 0, banned: false });
    u.warn += 1;
    if (u.warn >= 3 && isBotAdmin) {
      u.warn = 0;
      await conn.groupParticipantsUpdate(m.chat, new Array(m.sender), 'remove').catch(() => {});
      clearGroupCache(m.chat);
      await conn.sendMessage(m.chat, { text: `🚨 *ANTITOXIC:* @${m.senderNum} acumuló *3/3 advertencias* y fue expulsado.`, mentions: new Array(m.sender) });
    } else {
      await conn.sendMessage(m.chat, { text: `🤬 *ANTITOXIC:* Modera tu vocabulario @${m.senderNum}.\nAdvertencia: *${u.warn}/3*`, mentions: new Array(m.sender) });
    }
    return true;
  }
  return false;
};

handler.command = /^(tagall|hidetag|grupo|kick|promote|demote|warn|unwarn|listwarn|link|revoke|setname|setdesc|del|antilink|antilink2|allowbrawl|detect|antitoxic|modoadmin)$/i;
export default handler;
