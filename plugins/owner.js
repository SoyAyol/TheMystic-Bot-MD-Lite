import { limpiarSesion } from '../index.js';

const INVITE_REGEX = /chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i;

export default {
  owner: true,
  command: new Array(
    'reiniciar', 'limpiar', 'ds', 'antiprivado', 'public', 'self',
    'gconly', 'pconly', 'banchat', 'unbanchat', 'join', 'leave',
    'bcgc', 'grupos', 'autoadmin', 'block', 'unblock'
  ),

  run: async ({ conn, m, chat, sender, isGroup, args, text, usedPrefix, command, reply }) => {
    const s = global.db.settings;
    switch (command) {
      case 'reiniciar':
        await reply('*[ 🔄 ] Reiniciando el servidor...*');
        setTimeout(() => process.kill(process.pid, 'SIGINT'), 500);
        return;
      case 'limpiar':
      case 'ds':
        return reply(`*[ 🧹 ] Sesión optimizada:* Se eliminaron *${limpiarSesion(true)}* archivos temporales (creds.json intacto).`);
      case 'antiprivado':
      case 'gconly':
      case 'pconly': {
        const opt = (args[0] || '').toLowerCase();
        if (opt !== 'on' && opt !== 'off') return reply(`*[ ℹ️ ] Uso:* ${usedPrefix + command} on / off`);
        const on = opt === 'on';
        s[command] = on;
        if (command === 'gconly' && on) s.pconly = false;
        if (command === 'pconly' && on) s.gconly = false;
        return reply(`*[ 🛡️ ] ${command.toUpperCase()}* ha sido *${on ? 'ACTIVADO' : 'DESACTIVADO'}*.`);
      }
      case 'public':
        s.self = false;
        return reply('*[ 🌐 ] Modo PÚBLICO activado.* Todos los usuarios pueden usar el bot.');
      case 'self':
        s.self = true;
        return reply('*[ 🔒 ] Modo PRIVADO (Self) activado.* Solo los propietarios pueden usar el bot.');
      case 'banchat':
      case 'unbanchat':
        if (!isGroup) return reply('*[ ⚠️ ] Usa este comando dentro del grupo.*');
        global.db.chats[chat].isBanned = command === 'banchat';
        return reply(command === 'banchat' ? '*[ 🔇 ] Grupo silenciado.*' : '*[ 🔊 ] Grupo reactivado.*');
      case 'join': {
        const match = (text || '').match(INVITE_REGEX);
        if (!match) return reply(`*[ ℹ️ ] Uso:* ${usedPrefix}join <enlace de WhatsApp>`);
        try {
          await conn.groupAcceptInvite(match[1]);
          return reply('*[ ✅ ] El bot se unió al grupo correctamente.*');
        } catch {
          return reply('*[ ❌ ] No se pudo unir al grupo.* Verifica que el enlace sea válido.');
        }
      }
      case 'leave':
        if (!isGroup) return reply('*[ ⚠️ ] Este comando solo funciona dentro de un grupo.*');
        await reply('*[ 👋 ] Saliendo del grupo...*');
        delete global.db.chats[chat];
        global.invalidateGroupCache(chat);
        return conn.groupLeave(chat);
      case 'bcgc': {
        if (!text) return reply(`*[ ℹ️ ] Uso:* ${usedPrefix}bcgc <mensaje>`);
        const jids = Object.keys(await conn.groupFetchAllParticipating());
        if (!jids.length) return reply('*[ ⚠️ ] El bot no está en ningún grupo.*');
        await reply(`*[ 📢 ] Enviando comunicado a ${jids.length} grupos...*`);
        const broadcastMsg = `╭─〔 *COMUNICADO OFICIAL* 〕─┐\n${text}\n╰─────────────────────────┘`;
        let sent = 0;
        for (const jid of jids) {
          try { await conn.sendMessage(jid, { text: broadcastMsg }); sent++; await new Promise((r) => setTimeout(r, 1200)); } catch {}
        }
        return reply(`*[ ✅ ] Comunicado enviado a ${sent}/${jids.length} grupos.*`);
      }
      case 'grupos': {
        const list = Object.values(await conn.groupFetchAllParticipating());
        if (!list.length) return reply('*[ ℹ️ ] El bot no participa en ningún grupo actualmente.*');
        const lines = list.map((g, i) => `│ ${i + 1}. *${g.subject || 'Sin nombre'}* (${g.participants?.length || 0} miembros)`).join('\n');
        return reply(`╭─〔 *GRUPOS ACTIVOS (${list.length})* 〕─┐\n${lines}\n╰────────────────────────────┘`);
      }
      case 'autoadmin': {
        if (!isGroup) return reply('*[ ⚠️ ] Solo funciona en grupos.*');
        const meta = await global.getGroupMetadata(conn, chat);
        const participants = meta?.participants || new Array();
        const me = global.cleanId(sender);
      const meAlt = global.cleanId(m.key.participantAlt || sender);
      const ownerObj = participants.find(
        (p) =>
          global.cleanId(p.id) === me ||
          global.cleanId(p.lid) === me ||
          global.cleanId(p.jid) === me ||
          global.cleanId(p.id) === meAlt ||
          global.cleanId(p.lid) === meAlt ||
          global.cleanId(p.jid) === meAlt
      );
        if (!participants.find((p) => (global.cleanId(p.id) === botNum || (botLid && global.cleanId(p.lid) === botLid)) && p.admin)) {
          return reply('*[ ⚠️ ] El bot necesita ser administrador para darte admin.*');
        }
        const me = global.cleanId(sender);
        const ownerObj = participants.find((p) => global.cleanId(p.id) === me || global.cleanId(p.lid) === me || global.cleanId(p.jid) === me);
        if (!ownerObj) return reply('*[ ⚠️ ] No se pudo localizar tu usuario en la lista del grupo.*');
        if (ownerObj.admin) return reply('*[ ℹ️ ] Ya eres administrador en este grupo.*');
        await conn.groupParticipantsUpdate(chat, new Array(ownerObj.id), 'promote');
        global.invalidateGroupCache(chat);
        return reply('*[ 👑 ] Listo, ahora eres administrador.*');
      }
      case 'block':
      case 'unblock': {
        const target = isGroup ? global.getTargetUser(m, args) : chat;
        if (!target || target.endsWith('@g.us')) return reply(`*[ ℹ️ ] Menciona, responde o escribe el número:* ${usedPrefix + command} <usuario>`);
        await conn.updateBlockStatus(target, command);
        return reply(`*[ ${command === 'block' ? '🚫' : '✅'} ]* Usuario *@${global.cleanId(target)}* ${command === 'block' ? 'bloqueado' : 'desbloqueado'}.`, { mentions: new Array(target) });
      }
    }
  }
};
