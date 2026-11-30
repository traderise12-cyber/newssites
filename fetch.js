// Скрипт запускается на GitHub Actions: забирает посты и сохраняет их в news.json
// Новые посты добавляются к уже сохранённым, поэтому история накапливается.
const fs = require('fs');

const CHANNELS = ['StandKnifeCode', 'standknife']; // сюда можно добавлять другие каналы
const PAGES = 3;      // сколько страниц истории тянуть назад (примерно по 20 постов каждая)
const KEEP = 300;     // сколько постов хранить всего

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

async function loadChannel(ch) {
  const posts = [];
  let before = null;
  for (let page = 0; page < PAGES; page++) {
    const url = 'https://t.me/s/' + ch + (before ? '?before=' + before : '');
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) throw new Error(ch + ': HTTP ' + res.status);
    const html = await res.text();
    const found = parseChannel(html, ch);
    console.log(ch + ' стр.' + (page + 1) + ': html ' + html.length + ' байт, блоков ' +
      (html.split('tgme_widget_message_wrap').length - 1) + ', постов разобрано ' + found.length);
    if (!found.length) break;
    posts.push(...found);
    const ids = found.map((p) => Number(p.id.split('/')[1])).filter(Boolean);
    if (!ids.length) break;
    before = Math.min(...ids);
  }
  return posts;
}

async function main() {
  let old = [];
  try { old = JSON.parse(fs.readFileSync('news.json', 'utf8')); } catch (e) {}

  const results = await Promise.allSettled(CHANNELS.map(loadChannel));
  const fresh = [];
  for (const r of results) {
    if (r.status === 'fulfilled') fresh.push(...r.value);
    else console.error('Ошибка:', r.reason.message);
  }
  if (!fresh.length) {
    console.error('Постов не найдено, news.json не меняю');
    process.exit(1); // красный крестик в Actions, чтобы было видно проблему
  }

  const byId = new Map();
  for (const p of [...old, ...fresh]) byId.set(p.id, p); // свежая версия заменяет старую
  const all = [...byId.values()].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  fs.writeFileSync('news.json', JSON.stringify(all.slice(0, KEEP), null, 1));
  console.log('Всего сохранено постов:', Math.min(all.length, KEEP));
}

main();
