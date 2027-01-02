import { readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'

// Export a second, self-contained copy that also runs when opened via file://.
const mime = { '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.webm': 'audio/webm' }
const embed = path => 'data:' + mime[extname(path)] + ';base64,' + readFileSync(join('dist', path)).toString('base64')
const source = path => readFileSync(join('dist', path), 'utf8')
const notices = ['three', '@fontsource/anton', '@fontsource/barlow', '@fontsource/barlow-condensed']
  .map(name => name + '\n\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
  .join('\n\n')
writeFileSync('dist/THIRD-PARTY-NOTICES.txt', notices)
const html = source('index.html')
  .replace('</body>', () => '<script type="text/plain" id="licenses">' + notices + '</script>\n</body>')
  .replace(/<link rel="preload"[^>]+>/, '')
  .replace('./mark.svg', () => embed('mark.svg'))
  .replace(/<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/, (_, path) => {
    const css = source(path).replace(/\.\/[\w.-]+\.woff2?/g, font => embed(join('assets', font)))
    return '<style>' + css + '</style>'
  })
  .replace(/<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/, (_, path) => {
    const js = source(path).replace(/(?<=["'`])[\w-]+\.(?:webp|mp3|webm)(?=["'`])/g, embed).replace(/<\/script/gi, '<\\/script')
    return '<script type="module">' + js + '</script>'
  })
if (/assets\/|\.woff2?\b/.test(html) || html.match(/data:image\/webp/g)?.length !== 7 || html.match(/data:audio\/mpeg/g)?.length !== 2 ||
    html.match(/data:audio\/webm/g)?.length !== 3) {
  throw Error('Standalone game still has external assets')
}
writeFileSync('dist/Ashfall.html', html)
