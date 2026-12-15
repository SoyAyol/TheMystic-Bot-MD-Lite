const cleanId = (s) => {
  if (typeof s !== 'string' || !s) return '';
  const a = s.indexOf('@');
  const c = s.indexOf(':');
  const end = c !== -1 && (a === -1 || c < a) ? c : a;
  return end !== -1 ? s.slice(0, end) : s;
};

const EIGHT_BALL = [
  'Sí, definitivamente.',
  'Es totalmente seguro.',
  'Sin ninguna duda.',
  'Todo apunta a que sí.',
  'Probablemente sí.',
  'Pregunta de nuevo más tarde.',
  'Mejor no decirte ahora.',
  'No cuentes con ello.',
  'Mi respuesta es no.',
  'Mis fuentes dicen que no.',
  'Muy dudoso.'
];

const PPT_OPTIONS = ['piedra', 'papel', 'tijera'];

export default {
  command: [
    'ppt',
    'dado', 'dice',
    'moneda', 'coin',
    'pregunta', '8ball',
    'ship', 'formarpareja',
    'love', 'amor',
    'top'
  ],

  run: async ({ conn, m, chat, sender, isGroup, args, text, usedPrefix, command, reply }) => {
    switch (command) {
      case 'ppt': {
        const userChoice = (args[0] || '').toLowerCase();
        if (!PPT_OPTIONS.includes(userChoice)) {
          return reply(`*[ ℹ️ ] Uso:* ${usedPrefix}ppt piedra / papel / tijera`);
        }
        const botChoice = PPT_OPTIONS[(Math.random() * 3) | 0];
        let result = '🤝 *¡Empate!*';
        if (
          (userChoice === 'piedra' && botChoice === 'tijera') ||
          (userChoice === 'papel' && botChoice === 'piedra') ||
          (userChoice === 'tijera' && botChoice === 'papel')
        ) {
          result = '🎉 *¡Ganaste!*';
        } else if (userChoice !== botChoice) {
          result = '🤖 *¡Gané yo!*';
        }
        return reply(
          `*[ ✊✋✌️ PIEDRA, PAPEL O TIJERA ]*\n` +
          `▸ *Tú:* ${userChoice}\n` +
          `▸ *Bot:* ${botChoice}\n` +
          `▸ *Resultado:* ${result}`
        );
      }

      case 'dado':
      case 'dice': {
        const num = ((Math.random() * 6) | 0) + 1;
        return reply(`🎲 *Has lanzado el dado y cayó en:* *${num}*`);
      }

      case 'moneda':
      case 'coin': {
        const side = Math.random() < 0.5 ? '🪙 *Cara*' : '🦅 *Cruz*';
        return reply(`*Lanzaste una moneda al aire y salió:* ${side}`);
      }

      case 'pregunta':
      case '8ball': {
        if (!text) return reply(`*[ ℹ️ ] Uso:* ${usedPrefix}${command} ¿Hoy tendré suerte?`);
        const ans = EIGHT_BALL[(Math.random() * EIGHT_BALL.length) | 0];
        return reply(`🎱 *Pregunta:* ${text}\n🔮 *Respuesta:* ${ans}`);
      }

      case 'love':
      case 'amor': {
        const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
        const target = mentioned || m.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) return reply(`*[ ℹ️ ] Menciona o responde a alguien:* ${usedPrefix}${command} @usuario`);
        const pct = (Math.random() * 101) | 0;
        return conn.sendMessage(
          chat,
          {
            text: `❤️ *MEDIDOR DE AMOR* ❤️\nEl amor entre @${cleanId(sender)} y @${cleanId(target)} es del *${pct}%*`,
            mentions: [sender, target]
          },
          { quoted: m }
        );
      }

      case 'ship':
      case 'formarpareja': {
        if (!isGroup) return reply('*[ ⚠️ ] Este comando solo funciona en grupos.*');
        const meta = await global.getGroupMetadata(conn, chat);
        const members = (meta.participants || []).map((p) => p.id);
        if (members.length < 2) return reply('*[ ⚠️ ] Se necesitan al menos 2 miembros en el grupo.*');

        const i1 = (Math.random() * members.length) | 0;
        let i2 = (Math.random() * (members.length - 1)) | 0;
        if (i2 >= i1) i2++;

        const p1 = members[i1];
        const p2 = members[i2];
        const pct = (Math.random() * 101) | 0;

        return conn.sendMessage(
          chat,
          {
            text:
              `💘 *NUEVA PAREJA DEL GRUPO* 💘\n` +
              `▸ @${cleanId(p1)} ❤️ @${cleanId(p2)}\n` +
              `▸ *Compatibilidad:* *${pct}%*`,
            mentions: [p1, p2]
          },
          { quoted: m }
        );
      }

      case 'top': {
        if (!isGroup) return reply('*[ ⚠️ ] Este comando solo funciona en grupos.*');
        if (!text) return reply(`*[ ℹ️ ] Uso:* ${usedPrefix}top <categoría>`);
        const meta = await global.getGroupMetadata(conn, chat);
        const pool = (meta.participants || []).map((p) => p.id);
        const count = Math.min(5, pool.length);
        const picked = new Array();

        for (let i = 0; i < count; i++) {
          const idx = (Math.random() * pool.length) | 0;
          picked.push(pool[idx]);
          pool.splice(idx, 1);
        }

        const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
        let msg = `🏆 *TOP ${count} ${text.toUpperCase()}* 🏆\n\n`;
        for (let i = 0; i < picked.length; i++) {
          msg += `${medals[i]} @${cleanId(picked[i])}\n`;
        }

        return conn.sendMessage(chat, { text: msg.trim(), mentions: picked }, { quoted: m });
      }
    }
  }
};
