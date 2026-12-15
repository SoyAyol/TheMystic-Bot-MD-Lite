import { getUserLocalDateTime } from '../lib/geo.js';

export default {
  command: new Array('menu'),
  run: async (m, { conn, usedPrefix: p }) => {
    const realJid = m.key?.participantAlt || m.key?.remoteJidAlt || m.sender;
    const { fecha, hora } = getUserLocalDateTime(realJid);
    const u = process.uptime() | 0;

    await conn.sendMessage(m.chat, {
      text: `❖––––––『 *THE MYSTIC - LITE* 』
┊✦ 👋 *Hola,* @${global.cleanId(m.sender)}
┊✦ 📅 *Fecha:* ${fecha}
┊✦ ⏳ *Hora:* ${hora}
┊✦ ⚡ *Activo:* ${(u / 3600) | 0}h ${((u % 3600) / 60) | 0}m ${u % 60}s
╰━═┅═━––––––๑

*❖─┅──┅〈 INFO Y SISTEMA 〉*
*┊»* ${p}menu
*┊»* ${p}ping
*╰┅────────┅✦*

*❖─┅──┅〈 HERRAMIENTAS 〉*
*┊»* ${p}calc *<operación>*
*┊»* ${p}traducir *<idioma> <texto>*
*┊»* ${p}tts *<texto>*
*┊»* ${p}clima *[ciudad]*
*┊»* ${p}acortar *<url>*
*╰┅────────┅✦*

*❖─┅──┅〈 BRAWL STARS 〉*
*┊»* ${p}perfil *<#TAG>*
*┊»* ${p}club *<#TAG>*
*╰┅────────┅✦*

*❖─┅──┅〈 JUEGOS 〉*
*┊»* ${p}gato | ${p}delgato
*┊»* ${p}ppt *<piedra/papel/tijera>*
*┊»* ${p}dado | ${p}moneda
*┊»* ${p}pregunta *<texto>*
*┊»* ${p}amor *<@usuario>*
*┊»* ${p}ship
*┊»* ${p}top *<categoría>*
*╰┅────────┅✦*

*❖─┅──┅〈 GRUPOS 〉*
*┊»* ${p}tagall *<texto>*
*┊»* ${p}hidetag *<texto>*
*┊»* ${p}grupo *<abrir/cerrar>*
*┊»* ${p}kick *<@usuario>*
*┊»* ${p}promote *<@usuario>*
*┊»* ${p}demote *<@usuario>*
*┊»* ${p}warn *<@usuario>*
*┊»* ${p}unwarn *<@usuario>*
*┊»* ${p}listwarn
*┊»* ${p}link | ${p}revoke
*┊»* ${p}setname *<texto>*
*┊»* ${p}setdesc *<texto>*
*┊»* ${p}del *(responder)*
*┊»* ${p}antilink *<on/off>*
*┊»* ${p}antilink2 *<on/off>*
*┊»* ${p}allowbrawl *<on/off>*
*┊»* ${p}detect *<on/off>*
*┊»* ${p}antitoxic *<on/off>*
*┊»* ${p}modoadmin *<on/off>*
*╰┅────────┅✦*

*❖─┅──┅〈 PROPIETARIO 〉*
*┊»* ${p}reiniciar
*┊»* ${p}limpiar | ${p}ds
*┊»* ${p}antiprivado *<on/off>*
*┊»* ${p}public | ${p}self
*┊»* ${p}gconly | ${p}pconly *<on/off>*
*┊»* ${p}banchat | ${p}unbanchat
*┊»* ${p}join *<enlace>*
*┊»* ${p}leave
*┊»* ${p}bcgc *<texto>*
*┊»* ${p}grupos
*┊»* ${p}autoadmin
*┊»* ${p}block | ${p}unblock
*╰┅────────┅✦*

_${global.wm || ''}_`,
      mentions: new Array(m.sender)
    }, { quoted: m });
  }
};
