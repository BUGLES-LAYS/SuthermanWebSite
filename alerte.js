import https from 'node:https';

// Alerte dans un salon privé. Sans DISCORD_WEBHOOK_URL, rien n'est envoyé ; un échec ne bloque jamais le site.
export function alerte(message, variable = 'DISCORD_WEBHOOK_URL', mentions = { parse: [] }) {
  const url = process.env[variable];
  if (!url?.startsWith('https://discord.com/api/webhooks/')) return;
  const data = JSON.stringify({ content: message.slice(0, 500), allowed_mentions: mentions });
  const q = https.request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), 'User-Agent': 'DiscordBot (sutherman, 1.0)' } }, r => {
    r.resume();
    if (r.statusCode >= 300) console.error(`Alerte Discord : HTTP ${r.statusCode}`);
  });
  q.on('error', e => console.error(`Alerte Discord : ${e.message}`));
  q.setTimeout(8000, () => q.destroy(new Error('délai dépassé'))); q.end(data);
}
