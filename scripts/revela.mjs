// Uma linha de luz desce a página, a partir da abertura, revelando cada imagem na ordem do README.
// Uso: node revela.mjs <pasta com README.md e assets>. Pode rodar mais de uma vez.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const INICIO = 1.2      // segundos até a linha sair de baixo da abertura
const VELOCIDADE = 600  // pixels da página por segundo
const REPETE = 18       // a cada quantos segundos a linha passa de novo (sem esconder nada)
const LARGURA = 846     // largura do README no GitHub

const base = process.argv[2] ?? '.', n = v => +v.toFixed(3)
const imgs = [...readFileSync(join(base, 'README.md'), 'utf8').matchAll(/<img src="\.\/assets\/([\w-]+\.svg)"[^>]*? width="([\d.]+)%"/g)].map(m => [m[1], +m[2] / 100])
let y = 0, x = 0, total = 0
for (const [arq, frac] of imgs) {
  const cam = join(base, 'assets', arq); let s = readFileSync(cam, 'utf8')
  const [vx, vy, vw, vh] = s.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number), esc = LARGURA * frac / vw, alt = vh * esc
  if (arq !== 'intro.svg') {
    const novo = !s.includes('<!--rv-->'), t0 = n(INICIO + y / VELOCIDADE), v = VELOCIDADE / esc, R = 150, F = 90
    s = s.replace(/<!--rv-->[\s\S]*?<!--\/rv-->/, '')
    if (novo) {
      if (s.includes('class="ent"')) s = s.replace(/class="ent"(?: style="animation-delay:([\d.]+)s")?/g, (_, d) => `class="ent" style="animation-delay:${n(t0 + .12 + +(d ?? 0))}s"`)
      else if (!arq.startsWith('contribuicoes')) s = s.replace(/(<\/defs><rect [^>]*\/>)([\s\S]*)<\/svg>/, '$1<g class="rv-s">$2</g></svg>')
    }
    const dc = n((vh + F) / v), db = (vh + R) / v, pc = n(db / REPETE * 100), fim = arq === imgs.at(-1)[0]
    s = s.replace(/<\/svg>\s*$/, `<!--rv--><style>.rv-s{animation:rvs 1.1s cubic-bezier(.16,1,.3,1) ${n(t0 + .1)}s both}@keyframes rvs{from{transform:translateY(64px)}}.rv-c{animation:rvc ${dc}s linear ${t0}s both}@keyframes rvc{to{transform:translateY(${n(vh + F)}px)}}.rv-l{animation:rvl ${REPETE}s linear ${t0}s infinite both}@keyframes rvl{0%{transform:none;opacity:1}${pc}%{transform:translateY(${n(vh + R)}px);opacity:1}${n(pc + .01)}%,100%{transform:translateY(${n(vh + R)}px);opacity:0}}@media (prefers-reduced-motion:reduce){.rv-s{animation:none}.rv-c,.rv-l{display:none}}</style><defs><linearGradient id="rvp" x2="0" y2="1"><stop stop-opacity="0"/><stop offset="1"/></linearGradient><linearGradient id="rvg" x2="0" y2="1"><stop stop-color="#4dff95" stop-opacity="0"/><stop offset="1" stop-color="#4dff95" stop-opacity=".3"/></linearGradient><linearGradient id="rvb"><stop stop-color="#4dff95" stop-opacity="${frac < 1 ? 1 : 0}"/><stop offset=".5" stop-color="#f2fff7"/><stop offset="1" stop-color="#4dff95" stop-opacity="${frac < 1 ? 1 : 0}"/></linearGradient>${fim ? `<clipPath id="rvq"><path d="M${vx} ${vy}h${vw}v${vh - 20}a20 20 0 0 1 -20 20h${40 - vw}a20 20 0 0 1 -20 -20z"/></clipPath>` : ''}</defs><g${fim ? ' clip-path="url(#rvq)"' : ''}><g class="rv-c"><rect x="${vx}" y="${n(vy - F)}" width="${vw}" height="${F + 1}" fill="url(#rvp)"/><rect x="${vx}" y="${vy}" width="${vw}" height="${vh + 1}"/></g><g class="rv-l"><rect x="${vx}" y="${n(vy - R)}" width="${vw}" height="${R}" fill="url(#rvg)"/><rect x="${vx}" y="${n(vy - 3)}" width="${vw}" height="3" fill="url(#rvb)"/></g></g><!--/rv--></svg>\n`)
    writeFileSync(cam, s)
  }
  x += frac; if (x > .98) { x = 0; y += alt; if (arq === 'intro.svg') y = 0; total = y }
}
console.log(`linha percorre ${Math.round(total)} px em ${(total / VELOCIDADE).toFixed(1)} s`)
