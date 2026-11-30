// Скрипт запускается на GitHub Actions: забирает посты и сохраняет их в news.json
const fs = require('fs');

const CHANNELS = ['StandKnifeCode', 'standknife']; // сюда можно добавлять другие каналы

function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function htmlToText(html) {
  return decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
}

function parseChannel(html, channel) {
  const posts = [];
  const chunks = html.split('tgme_widget_message_wrap').slice(1);
  for (const c of chunks) {
    const id = (c.match(/data-post="([^"]+)"/) || [])[1];
    if (!id) continue;
    const textHtml = (c.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/) || [])[1];
    const date = (c.match(/<time[^>]*datetime="([^"]+)"/) || [])[1];
    const photo = (c.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/) || [])[1];
    const text = textHtml ? htmlToText(textHtml) : '';
    if (!text && !photo) continue;
    posts.push({ channel, id, link: 'https://t.me/' + id, text, photo: photo || null, date: date || null });
  }
  return posts;
}

async function main() {
  const results = await Promise.allSettled(
    CHANNELS.map(async (ch) => {
      const res = await fetch('https://t.me/s/' + ch, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!res.ok) throw new Error(ch + ': HTTP ' + res.status);
      return parseChannel(await res.text(), ch);
    })
  );
  const all = [];
  for (const r of results) {
    if (r.status === 'fulfilled') all.push(...r.value);
    else console.error('Ошибка:', r.reason.message);
  }
  if (!all.length) { console.error('Постов не найдено, news.json не меняю'); return; }
  all.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  fs.writeFileSync('news.json', JSON.stringify(all.slice(0, 60), null, 1));
  console.log('Сохранено постов:', Math.min(all.length, 60));
}

main();
