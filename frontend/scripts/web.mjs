// Web sürümünün içerik paketini tek dosyada toplar: content/bank + content/web
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../../content/', import.meta.url)
const out = {}
for (const folder of ['bank/', 'web/']) {
  for (const name of readdirSync(new URL(folder, root)).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort()) {
    const bundle = JSON.parse(readFileSync(new URL(folder + name, root), 'utf8'))
    for (const [key, items] of Object.entries(bundle)) if (Array.isArray(items)) (out[key] ??= []).push(...items)
  }
}
const dist = new URL('../dist/', import.meta.url)
writeFileSync(new URL('icerik.json', dist), JSON.stringify(out))
// GitHub Pages bilinmeyen adreslerde 404.html gösterir; uygulama yönlendirmeyi kendisi yapar
writeFileSync(new URL('404.html', dist), readFileSync(new URL('index.html', dist)))
console.log(Object.entries(out).map(([k, v]) => `${k}=${v.length}`).join(', '))
