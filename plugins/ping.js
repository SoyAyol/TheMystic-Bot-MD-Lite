import os from 'os';

function formatUptime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h}h ${m}m ${s}s`;
}

export default {
  command: ['ping', 'estado', 'info'],
  run: async ({ reply, receivedAt }) => {
    const start = receivedAt ?? performance.now();
    const ramMB = (process.memoryUsage().rss / 1048576).toFixed(2);
    const uptime = formatUptime(process.uptime());
    const speed = Math.max(1, Math.round(performance.now() - start));

    const text =
      `╭─〔 *ESTADO DEL SISTEMA* 〕─┐\n` +
      `│ 🚀 *Velocidad:* ${speed} ms\n` +
      `│ 🧠 *RAM en uso:* ${ramMB} MB / 256 MB\n` +
      `│ ⏱️ *Activo:* ${uptime}\n` +
      `│ 💻 *Plataforma:* ${os.platform()}\n` +
      `╰─────────────────────────┘`;

    await reply(text);
  }
};
