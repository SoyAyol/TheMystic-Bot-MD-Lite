import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { limpiarSesion } from '../index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default {
  command: [
    'reiniciar',
    'limpiar',
    'ds',
    'antiprivado',
    'public',
    'self',
    'gconly',
    'pconly',
    'banchat',
    'unbanchat',
    'join',
    'leave',
    'bcgc',
    'grupos',
    'autoadmin',
    'block',
    'unblock',
  ],
  owner: true,

    async run(m, { conn, command, args, text, usedPrefix, isGroup, isBotAdmin, groupMetadata, chat, sender, settings }) {
    switch (command) {
      case 'reiniciar': {
        await m.reply('🔄 Reiniciando el bot...');
        global.saveDB();
        setTimeout(() => process.exit(0), 1000);
        break;
      }

      case 'limpiar':
      case 'ds': {
        const eliminados = limpiarSesion(command === 'ds');
        await m.reply(`🧹 Limpieza completada.\nArchivos eliminados: *${eliminados}*`);
        break;
      }

      case 'antiprivado': {
        const arg = (args[0] || '').toLowerCase();
        if (!['on', 'off'].includes(arg)) {
          return m.reply(`⚙️ Uso: *${usedPrefix}antiprivado on/off*\nEstado actual: *${settings.antiprivado ? 'Activado' : 'Desactivado'}*`);
        }
        settings.antiprivado = arg === 'on';
        global.saveDB();
        await m.reply(`✅ Antiprivado *${settings.antiprivado ? 'activado' : 'desactivado'}*.`);
        break;
      }

      case 'public': {
        settings.self = false;
        global.saveDB();
        await m.reply('🌐 Modo *público* activado. Todos pueden usar el bot.');
        break;
      }

      case 'self': {
        settings.self = true;
        global.saveDB();
        await m.reply('🔒 Modo *privado (self)* activado. Solo el propietario puede usar el bot.');
        break;
      }

      case 'gconly': {
        const arg = (args[0] || '').toLowerCase();
        if (!['on', 'off'].includes(arg)) {
          return m.reply(`⚙️ Uso: *${usedPrefix}gconly on/off*\nEstado actual: *${settings.gconly ? 'Activado' : 'Desactivado'}*`);
        }
        settings.gconly = arg === 'on';
        if (settings.gconly) settings.pconly = false;
        global.saveDB();
        await m.reply(`✅ Solo grupos (gconly) *${settings.gconly ? 'activado' : 'desactivado'}*.`);
        break;
      }

      case 'pconly': {
        const arg = (args[0] || '').toLowerCase();
        if (!['on', 'off'].includes(arg)) {
          return m.reply(`⚙️ Uso: *${usedPrefix}pconly on/off*\nEstado actual: *${settings.pconly ? 'Activado' : 'Desactivado'}*`);
        }
        settings.pconly = arg === 'on';
        if (settings.pconly) settings.gconly = false;
        global.saveDB();
        await m.reply(`✅ Solo privado (pconly) *${settings.pconly ? 'activado' : 'desactivado'}*.`);
        break;
      }

      case 'banchat': {
        if (!isGroup) return m.reply('⚠️ Este comando solo se puede usar en grupos.');
        chat.isBanned = true;
        global.saveDB();
        await m.reply('🔇 Chat silenciado. El bot ignorará los comandos aquí hasta que uses *.unbanchat*.');
        break;
      }

      case 'unbanchat': {
        if (!isGroup) return m.reply('⚠️ Este comando solo se puede usar en grupos.');
        chat.isBanned = false;
        global.saveDB();
        await m.reply('🔊 Chat reactivado. El bot volverá a responder en este grupo.');
        break;
      }

      case 'join': {
        const linkRegex = /chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i;
        const match = (text || '').match(linkRegex);
        if (!match) return m.reply(`⚠️ Ingresa un enlace válido de WhatsApp.\nEjemplo: *${usedPrefix}join https://whatsapp.com*`);
        try {
          await conn.groupAcceptInvite(match[1]);
          await m.reply('✅ Me uní al grupo correctamente.');
        } catch (e) {
          await m.reply(`❌ No pude unirme al grupo: ${e.message}`);
        }
        break;
      }

      case 'leave': {
        if (!isGroup) return m.reply('⚠️ Este comando solo se puede usar en grupos.');
        await m.reply('👋 Saliendo del grupo...');
        await conn.groupLeave(m.chat);
        break;
      }

      case 'bcgc': {
        if (!text) return m.reply(`⚠️ Escribe el mensaje que quieres difundir.\nEjemplo: *${usedPrefix}bcgc Hola a todos*`);
        const groups = Object.values(await conn.groupFetchAllParticipating());
        let sent = 0;
        for (const g of groups) {
          try {
            await conn.sendMessage(g.id, { text: `📢 *COMUNICADO DEL PROPIETARIO*\n\n${text}` });
            sent++;
            await new Promise((r) => setTimeout(r, 1200));
          } catch {}
        }
        await m.reply(`✅ Comunicado enviado a *${sent}* de *${groups.length}* grupos.`);
        break;
      }

      case 'grupos': {
        const groups = Object.values(await conn.groupFetchAllParticipating());
        if (!groups.length) return m.reply('ℹ️ El bot no está en ningún grupo.');
        const list = groups
          .map((g, i) => `${i + 1}. *${g.subject}*\n   👥 Participantes: ${g.participants?.length || 0}\n   🆔 \`${g.id}\``)
          .join('\n\n');
        await m.reply(`📋 *LISTA DE GRUPOS (${groups.length})*\n\n${list}`);
        break;
      }

      case 'autoadmin': {
        if (!isGroup) return m.reply('⚠️ Este comando solo se puede usar en grupos.');
        if (!isBotAdmin) return m.reply('⚠️ Necesito ser administrador del grupo para darte admin.');
        const participants = groupMetadata?.participants || [];
        const selfId = global.cleanId(sender);
        const selfAlt = global.cleanId(m.key.participantAlt || sender);
        const ownerObj = participants.find(
          (p) =>
            global.cleanId(p.id) === selfId ||
            global.cleanId(p.lid) === selfId ||
            global.cleanId(p.jid) === selfId ||
            global.cleanId(p.id) === selfAlt ||
            global.cleanId(p.lid) === selfAlt ||
            global.cleanId(p.jid) === selfAlt
        );
        if (!ownerObj) return m.reply('⚠️ No se pudo detectar tu ID en este grupo.');
        if (ownerObj.admin === 'admin' || ownerObj.admin === 'superadmin') {
          return m.reply('ℹ️ Ya eres administrador del grupo.');
        }
        await conn.groupParticipantsUpdate(from, [ownerObj.id], 'promote');
        await m.reply('✅ Ahora eres administrador del grupo.');
        break;
      }

      case 'block':
      case 'unblock': {
        const target = global.getTargetUser(m, text);
        if (!target) return m.reply(`⚠️ Etiqueta, responde o escribe el número.\nEjemplo: *${usedPrefix}${command} 521234567890*`);
        await conn.updateBlockStatus(target, command);
        await m.reply(`✅ Usuario @${global.cleanId(target)} *${command === 'block' ? 'bloqueado' : 'desbloqueado'}*.`, {
          mentions: [target],
        });
        break;
      }
    }
  },
};
