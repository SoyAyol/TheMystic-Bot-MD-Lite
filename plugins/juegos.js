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
  'Muy dudoso.',
];

const PPT_OPTIONS = ['piedra', 'papel', 'tijera'];

const NUM_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];
const WIN_LINES = [,
 ,
 ,
 ,
 ,
 ,
 ,
 ,
];

const tttGames = new Map();

const renderBoard = (board) => {
  const cells = board.map((v, i) => (v === 'X' ? '❌' : v === 'O' ? '⭕' : NUM_EMOJIS[i]));
  return `${cells[0]}${cells[1]}${cells[2]}\n${cells[3]}${cells[4]}${cells[5]}\n${cells[6]}${cells[7]}${cells[8]}`;
};

const checkWinner = (board) => {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every((c) => c !== null) ? 'DRAW' : null;
};

export default {
  command: new Array('ppt', 'dado', 'moneda', 'pregunta', 'amor', 'ship', 'top', 'gato', 'delgato'),

  async before(m, { conn }) {
    if (!m.isGroup) return false;
    const game = tttGames.get(m.chat);
    if (!game || game.state !== 'PLAYING') return false;

    const raw = (m.text || '').trim();
    if (!/^[1-9]$/.test(raw)) return false;

    const senderClean = global.cleanId(m.sender);
    const currentPlayer = game.turn === 'X' ? game.playerX : game.playerO;
    if (senderClean !== global.cleanId(currentPlayer)) return false;

    const idx = Number(raw) - 1;
    if (game.board[idx] !== null) {
      await m.reply('*[ ⚠️ ] Esa casilla ya está ocupada. Elige otro número del 1 al 9.*');
      return true;
    }

    game.board[idx] = game.turn;
    const result = checkWinner(game.board);
    const boardStr = renderBoard(game.board);

    if (result === 'X' || result === 'O') {
      const winner = result === 'X' ? game.playerX : game.playerO;
      tttGames.delete(m.chat);
      await conn.sendMessage(
        m.chat,
        {
          text:
            `🎉 *¡TRES EN RAYA — GANADOR!* 🎉\n\n` +
            `${boardStr}\n\n` +
            `🏆 *Ganador:* @${global.cleanId(winner)} (${result === 'X' ? '❌' : '⭕'})`,
          mentions: [game.playerX, game.playerO],
        },
        { quoted: m }
      );
      return true;
    }

    if (result === 'DRAW') {
      tttGames.delete(m.chat);
      await conn.sendMessage(
        m.chat,
        {
          text:
            `🤝 *¡TRES EN RAYA — EMPATE!* 🤝\n\n` +
            `${boardStr}\n\n` +
            `Ningún jugador logró conectar 3 en línea.`,
          mentions: [game.playerX, game.playerO],
        },
        { quoted: m }
      );
      return true;
    }

    game.turn = game.turn === 'X' ? 'O' : 'X';
    const nextPlayer = game.turn === 'X' ? game.playerX : game.playerO;

    await conn.sendMessage(
      m.chat,
      {
        text:
          `🎮 *TRES EN RAYA*\n\n` +
          `${boardStr}\n\n` +
          `▸ ❌: @${global.cleanId(game.playerX)}\n` +
          `▸ ⭕: @${global.cleanId(game.playerO)}\n` +
          `👉 *Turno de:* @${global.cleanId(nextPlayer)} (${game.turn === 'X' ? '❌' : '⭕'})\n` +
          `_Envía un número del 1 al 9 para jugar._`,
        mentions: [game.playerX, game.playerO],
      },
      { quoted: m }
    );
    return true;
  },
  run: async (m, { conn, args, text, usedPrefix, command, isAdmin, isOwner }) => {
    const reply = (txt) => m.reply(txt);
    const chat = m.chat;
    const sender = m.sender;
    const isGroup = m.isGroup;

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

      case 'dado': {
        const num = ((Math.random() * 6) | 0) + 1;
        return reply(`🎲 *Has lanzado el dado y cayó en:* *${num}*`);
      }

      case 'moneda': {
        const side = Math.random() < 0.5 ? '🪙 *Cara*' : '🦅 *Cruz*';
        return reply(`*Lanzaste una moneda al aire y salió:* ${side}`);
      }

      case 'pregunta': {
        if (!text) return reply(`*[ ℹ️ ] Uso:* ${usedPrefix}${command} ¿Hoy tendré suerte?`);
        const ans = EIGHT_BALL[(Math.random() * EIGHT_BALL.length) | 0];
        return reply(`🎱 *Pregunta:* ${text}\n🔮 *Respuesta:* ${ans}`);
      }

      case 'amor': {
        const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
        const target = mentioned || m.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) return reply(`*[ ℹ️ ] Menciona o responde a alguien:* ${usedPrefix}${command} @usuario`);
        const pct = (Math.random() * 101) | 0;
        return conn.sendMessage(
          chat,
          {
            text: `❤️ *MEDIDOR DE AMOR* ❤️\nEl amor entre @${global.cleanId(sender)} y @${global.cleanId(target)} es del *${pct}%*`,
            mentions: [sender, target],
          },
          { quoted: m }
        );
      }

      case 'ship': {
        if (!isGroup) return reply('*[ ⚠️ ] Este comando solo funciona en grupos.*');
        const meta = await global.getGroupMetadata(conn, chat);
        const members = (meta?.participants || new Array()).map((p) => p.id);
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
              `▸ @${global.cleanId(p1)} ❤️ @${global.cleanId(p2)}\n` +
              `▸ *Compatibilidad:* *${pct}%*`,
            mentions: [p1, p2],
          },
          { quoted: m }
        );
      }

      case 'top': {
        if (!isGroup) return reply('*[ ⚠️ ] Este comando solo funciona en grupos.*');
        if (!text) return reply(`*[ ℹ️ ] Uso:* ${usedPrefix}top <categoría>`);
        const meta = await global.getGroupMetadata(conn, chat);
        const pool = (meta?.participants || new Array()).map((p) => p.id);
        if (!pool.length) return reply('*[ ⚠️ ] No se pudieron obtener los participantes del grupo.*');

        const count = Math.min(10, pool.length);
        const picked = new Array();

        for (let i = 0; i < count; i++) {
          const idx = (Math.random() * pool.length) | 0;
          picked.push(pool[idx]);
          pool.splice(idx, 1);
        }

        const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
        let msg = `🏆 *TOP ${count} ${text.toUpperCase()}* 🏆\n\n`;
        for (let i = 0; i < picked.length; i++) {
          msg += `${medals[i]} @${global.cleanId(picked[i])}\n`;
        }

        return conn.sendMessage(chat, { text: msg.trim(), mentions: picked }, { quoted: m });
      }

      case 'gato': {
        if (!isGroup) return reply('*[ ⚠️ ] Este comando solo funciona en grupos.*');
        const existing = gatoGames.get(chat);

        if (existing) {
          if (existing.state === 'JUGANDO') {
            return reply(`*[ ⚠️ ] Ya hay una partida en curso en este grupo.*\nUsa *${usedPrefix}delgato* para cancelarla.`);
          }
          if (global.cleanId(existing.playerX) === global.cleanId(sender)) {
            return reply(`*[ ℹ️ ] Ya creaste la sala.*\nEsperando a que otro jugador escriba *${usedPrefix}gato* para unirse.`);
          }

          existing.playerO = sender;
          existing.state = 'JUGANDO';
          existing.turn = 'X';

          return conn.sendMessage(
            chat,
            {
              text:
                `🎮 *¡INICIA TRES EN RAYA!* 🎮\n\n` +
                `${renderBoard(existing.board)}\n\n` +
                `▸ ❌: @${global.cleanId(existing.playerX)}\n` +
                `▸ ⭕: @${global.cleanId(existing.playerO)}\n` +
                `👉 *Turno de:* @${global.cleanId(existing.playerX)} (❌)\n` +
                `_Envía un número del 1 al 9 para jugar._`,
              mentions: [existing.playerX, existing.playerO],
            },
            { quoted: m }
          );
        }

        gatoGames.set(chat, {
          state: 'ESPERANDO',
          playerX: sender,
          playerO: null,
          board: Array(9).fill(null),
          turn: 'X',
        });

        return conn.sendMessage(
          chat,
          {
            text:
              `🎮 *SALA DE TRES EN RAYA CREADA*\n\n` +
              `▸ ❌ *Jugador 1:* @${global.cleanId(sender)}\n` +
              `▸ ⭕ *Jugador 2:* _Esperando..._\n\n` +
              `Escribe *${usedPrefix}gato* para unirte a la partida.`,
            mentions: [sender],
          },
          { quoted: m }
        );
      }

      case 'delgato': {
        if (!isGroup) return reply('*[ ⚠️ ] Este comando solo funciona en grupos.*');
        const existing = gatoGames.get(chat);

        if (!existing) return reply('*[ ℹ️ ] No hay ninguna partida de Tres en Raya activa en este grupo.*');

        const sClean = global.cleanId(sender);
        const isPlayer =
          sClean === global.cleanId(existing.playerX) ||
          (existing.playerO && sClean === global.cleanId(existing.playerO));

        if (!isPlayer && !isAdmin && !isOwner) {
          return reply('*[ ⚠️ ] Solo los jugadores de la partida o un administrador pueden cancelarla.*');
        }

        gatoGames.delete(chat);
        return reply('🗑️ *Partida de Tres en Raya eliminada.*');
      }
    }
  },
};
