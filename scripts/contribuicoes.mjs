#!/usr/bin/env node
// Desenha o ano inteiro de contribuições do GitHub em 3D, em SVG animado, com o robô Bit pulando dia por dia.
// Uso: GITHUB_TOKEN=... node contribuicoes.mjs <usuario> <pasta de saida>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [usuario, saida = '.'] = process.argv.slice(2), token = process.env.GITHUB_TOKEN
if (!usuario || !token) { console.error('Uso: GITHUB_TOKEN=... node contribuicoes.mjs <usuario> <pasta de saida>'); process.exit(1) }

// ───────── aparência: mude aqui ─────────
const VERDES = ['#0f6b38', '#17a04f', '#2fdc78', '#8dffba', '#e2ffed'] // de poucas a muitas contribuições
const TONS = ['#2fdc78', '#ffffff', '#138a45', '#a9f5c6', '#6f8a7b', '#3d4f45'] // linguagens

const FUSO = 'America/Sao_Paulo'
const EXT = { py: 'Python', ts: 'TypeScript', tsx: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', css: 'CSS', scss: 'CSS', html: 'HTML', php: 'PHP', sh: 'Shell', ps1: 'PowerShell', dart: 'Dart', vue: 'Vue', java: 'Java', go: 'Go', rs: 'Rust', cs: 'C#', kt: 'Kotlin', rb: 'Ruby' }
// Código de terceiros commitado por engano distorce a conta (ex.: venv do Python dentro do repositório).
const TERCEIROS = /(^|\/)(\.?v?env|site-packages|node_modules|vendor|dist|build|staticfiles|Scripts|Lib|__pycache__)\/|\.min\.(js|css)$/

async function api(caminho, corpo) {
  const r = await fetch('https://api.github.com/' + caminho, {
    method: corpo ? 'POST' : 'GET', body: corpo && JSON.stringify(corpo),
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'contribuicoes-3d' },
  })
  if (r.status === 409) return null // repositório vazio
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status} em ${caminho}: ${(await r.text()).slice(0, 200)}`)
  const j = await r.json()
  if (j.errors) throw new Error(j.errors.map(e => e.message).join('; '))
  return j
}

async function buscar() {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date())
  const [ano, mes] = hoje.split('-').map(Number)
  const de = new Date(Date.UTC(ano, mes - 12, 1)).toISOString()
  const { data: { user } } = await api('graphql', {
    variables: { login: usuario, de },
    query: `query($login:String!,$de:DateTime!){user(login:$login){
      contributionsCollection(from:$de){contributionCalendar{weeks{contributionDays{date contributionCount weekday}}}}
      repositories(first:100,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){totalCount nodes{name}}}}`,
  })
  const semanas = user.contributionsCollection.contributionCalendar.weeks
    .map(w => w.contributionDays.filter(d => d.date >= de.slice(0, 10) && d.date <= hoje).map(d => ({ data: d.date, q: d.contributionCount, dia: d.weekday })))
    .filter(w => w.length)
  const dias = semanas.flat(), soma = {}
  const arvores = await Promise.all(user.repositories.nodes.map(({ name }) => api(`repos/${usuario}/${name}/git/trees/HEAD?recursive=1`)))
  for (const arv of arvores) {
    for (const f of arv?.tree ?? []) {
      const l = f.type === 'blob' && !TERCEIROS.test(f.path) && EXT[f.path.split('.').pop().toLowerCase()]
      if (l) soma[l] = (soma[l] ?? 0) + f.size
    }
  }
  const total = Object.values(soma).reduce((a, b) => a + b, 0)
  let seq = 0, maior = 0
  for (const d of dias) { seq = d.q ? seq + 1 : 0; maior = Math.max(maior, seq) }
  return {
    semanas, maior, repos: user.repositories.totalCount,
    linguagens: Object.entries(soma).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([nome, b]) => ({ nome, pct: b / total * 100 })),
    total: dias.reduce((a, d) => a + d.q, 0), ativos: dias.filter(d => d.q).length,
    recorde: dias.reduce((a, d) => d.q > a.q ? d : a),
  }
}

// ───────── desenho ─────────
const BIT = readFileSync(new URL('./bit.webp', import.meta.url)).toString('base64') // personagem renderizado em 3D
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const f1 = v => +v.toFixed(1), mil = v => v.toLocaleString('pt-BR'), pct = p => (p < 10 ? p.toFixed(1) : p.toFixed(0)).replace('.', ',') + '%', br = s => s.slice(8) + '/' + s.slice(5, 7)
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')
const rampa = t => { const x = Math.min(.9999, t) * (VERDES.length - 1), i = Math.floor(x); return mix(VERDES[i], VERDES[i + 1], x - i) }
const texto = (x, y, t, tam, cor, peso = 500, anc = 'start', ex = '') => `<text x="${f1(x)}" y="${f1(y)}" font-size="${tam}" font-weight="${peso}" fill="${cor}" text-anchor="${anc}" ${ex}>${t}</text>`

function desenhar(d, animado) {
  // o ano é uma faixa só na diagonal: semanas avançam para a direita e dias sobem para o fundo
  const W = 1280, MD = 99, RISE = 52, LAJE = 48, max = Math.max(1, d.recorde.q), dias = d.semanas.flat(), chaves = [...new Set(dias.map(c => c.data.slice(0, 7)))], T = Math.ceil(chaves.length / MD)
  let ini0 = 0, dAnt = -1; const pos = dias.map(c => { const dg = Math.floor(chaves.indexOf(c.data.slice(0, 7)) / MD); if (dg !== dAnt) { ini0 = 0; dAnt = dg } else if (c.dia === 0) ini0++; return { dg, col: ini0 } })
  const N = Math.max(...pos.map(o => o.col)) + 1, A = Math.min(24, 1236 / (N + 7 * T)), B = A / 2, OX = (W - (N + 7 * T) * A) / 2 + 7 * T * A, OY = 84, H = Math.ceil(OY + (N + 7 * T) * B + (T - 1) * RISE + LAJE + 26)
  const P = (c, l, dg) => [OX + (c - l) * A, OY + (c + l) * B + dg * RISE], alt = q => 5 + Math.pow(q / max, .7) * 60, pt = p => p.map(f1).join(' '), poli = (...p) => 'M' + p.map(pt).join('L') + 'Z'
  const lista = dias.map((c, i) => { const { dg, col } = pos[i], lin = dg * 7 + 6 - c.dia, [x, y] = P(col, lin, dg); return { ...c, dg, col, lin, x, y, h: c.q ? alt(c.q) : 0 } }), prim = lista[0], hoje = lista.at(-1)
  // dia alto = o maior do mês ou perto do recorde: o Bit precisa da escada
  const pico = new Map(); lista.forEach(c => { const m = c.data.slice(0, 7); if (c.dia && c.q > (pico.get(m)?.q ?? 0)) pico.set(m, c) })
  lista.forEach((c, i) => { c.escada = i > 0 && c.dia > 0 && (pico.get(c.data.slice(0, 7)) === c || c.q >= max * .55) })

  // ── física: gravidade única; a altura do pulo define o tempo de voo, e bloco mais alto devolve mais impulso
  const g = 1750, CONTATO = .07, chao = [], pulo = [], forma = [], quadro = [], placar = [[0, 0]], pools = [[], []]
  let t = 0, soma = 0, ant = prim, nh = 0
  const voo = (ap, h) => [Math.sqrt(2 * ap / g), Math.sqrt(2 * (ap - h) / g)] // subida e queda
  const saltar = (alvo, ap, h, leque) => {
    const [a, b] = voo(ap, h), f = a + b
    chao.push([t, ant.x, ant.y], [t + f, alvo.x, alvo.y], [t + f + CONTATO, alvo.x, alvo.y])
    pulo.push([t, 0], [t + a, -ap, 'sobe'], [t + f, -h, 'cai'], [t + f + CONTATO, 0])
    forma.push([t, 1.06, .92], [t + a * .5, .93, 1.1], [t + a, 1, 1], [t + f, .95, 1.07], [t + f + CONTATO * .6, 1.2, .78], [t + f + CONTATO, 1.06, .92])
    if (leque) for (let i = 0; i < 8; i++) quadro.push([t + f * (.04 + i * .105), 5 + i]); else quadro.push([t, 1], [t + a * .45, 2], [t + a * .85, 3], [t + a + b * .4, 4])
    if (leque) quadro.push([t + f * .9, 4]); quadro.push([t + f, 0]); t += f + CONTATO; ant = alvo; return t - CONTATO
  }
  const escalar = c => { // puxa a escada, sobe degrau por degrau, pisa no topo e esmaga
    const pe = { x: c.x - A, y: c.y + B, h: 0 }; if (Math.abs(ant.x - pe.x) > 1 || Math.abs(ant.y - pe.y) > 1) saltar(pe, ant.col === c.col ? 26 : 74, 0, ant.col !== c.col)
    const px = c.x - A * .74, py = c.y + B * .74, n = Math.max(3, Math.round(c.h / 9)), t0 = t, passo = .13
    chao.push([t, ant.x, ant.y], [t + .2, px, py]); pulo.push([t, 0]); forma.push([t, 1, 1]); quadro.push([t, 17]); t += .55; pulo.push([t, 0])
    for (let i = 1; i <= n; i++) { quadro.push([t, 15 + i % 2]); pulo.push([t + passo * .7, -c.h * i / n], [t + passo, -c.h * i / n]); t += passo }
    chao.push([t, px, py]); forma.push([t, 1, 1]); c.sobe = [t0, t + .16]; ant = { x: px, y: py }
    const a = Math.sqrt(2 * 26 / g); chao.push([t + 2 * a, c.x, c.y], [t + 2 * a + CONTATO, c.x, c.y]); pulo.push([t, -c.h], [t + a, -c.h - 26, 'sobe'], [t + 2 * a, -c.h, 'cai'], [t + 2 * a + CONTATO, 0])
    forma.push([t + a, .94, 1.08], [t + 2 * a, .95, 1.07], [t + 2 * a + CONTATO * .6, 1.28, .7], [t + 2 * a + CONTATO, 1.06, .92]); quadro.push([t, 2], [t + a, 4], [t + 2 * a, 0]); t += 2 * a + CONTATO; ant = c; return t - CONTATO
  }
  const bateu = (c, tm) => { c.pousa = tm; if (c.q) { soma += c.q; placar.push([tm, soma]); pools[nh++ % 2].push([tm, c]) } }
  // cai do céu em 1º de janeiro
  const QUEDA = Math.sqrt(2 * 620 / g); chao.push([0, prim.x, prim.y]); pulo.push([0, -620 - prim.h], [QUEDA, -prim.h, 'cai'], [QUEDA + CONTATO, 0]); forma.push([0, .9, 1.12], [QUEDA, .9, 1.12], [QUEDA + CONTATO, 1.3, .66], [QUEDA + .2, 1, 1]); quadro.push([0, 4], [QUEDA, 0]); bateu(prim, QUEDA); t = QUEDA + .4
  for (const c of lista.slice(1).filter(c => c.q || c === hoje)) { const longe = c.dg !== ant.dg, sem = longe || c.col !== ant.col, rebote = (ant.h ?? 0) * .2; bateu(c, c.escada ? escalar(c) : saltar(c, sem ? 62 + c.h * .6 : 20 + c.h + rebote, c.h, sem)) }
  const fim = t
  for (const ap of [44, 30, 58]) { const i = quadro.length; saltar(hoje, ap, 0); quadro.splice(i, 9, [quadro[i][0], 14]) } // comemora
  quadro.push([t, 13]); const volta = t + .5, sobe = volta + .1; quadro.push([volta - .12, 0], [sobe, 2]); pulo.push([sobe, 0], [sobe + .5, -900, 'reta']); forma.push([volta - .12, 1.06, .92], [sobe - .03, 1.25, .7], [sobe + .06, .86, 1.2])
  const DUR = volta + 1.9; pulo.push([DUR, -900]); chao.push([sobe + .6, hoje.x, hoje.y], [sobe + .601, prim.x, prim.y])
  for (const a of [chao, forma, quadro, placar]) if (a.at(-1)[0] < DUR) a.push(a === placar ? [DUR - .3, 0] : [DUR, ...a.at(-1).slice(1)])
  if (placar.at(-1)[0] < DUR) placar.push([DUR, 0])

  const limpo = a => a.filter((k, i) => !i || k[0] - a[i - 1][0] > 1e-6), kt = v => +(v / DUR).toFixed(6), dur = `dur="${DUR.toFixed(2)}s" repeatCount="indefinite"`
  // curvas exatas da parábola: desaceleração constante na subida, aceleração constante na queda
  const EASE = { sobe: '.3333 .6667 .6667 1', cai: '.3333 0 .6667 .3333', reta: '.5 0 .8 .6' }
  const curvas = a => `calcMode="spline" keySplines="${limpo(a).slice(1).map(k => EASE[k.at(-1)] ?? '0 0 1 1').join(';')}"`
  const anima = (tag, attr, a, val, ex = '') => { if (!animado) return ''; a = limpo(a); return `<${tag} attributeName="${attr}" ${dur} ${ex} keyTimes="${a.map(k => kt(k[0])).join(';')}" values="${a.map(val).join(';')}"/>` }

  // ── escadaria: cada degrau tem piso, blocos e os meses gravados na frente
  const porMes = new Map(); lista.forEach(c => { const m = c.data.slice(0, 7), o = porMes.get(m) ?? { ini: c.col - c.dia / 7, q: 0, dg: c.dg }; o.q += c.q; o.fim = c.col + 1 - (6 - c.dia) / 7; porMes.set(m, o); if (o.ini < c.col - 6) o.ini = o.ini })
  const desenhaBloco = c => {
    const topo = c.data === d.recorde.data ? '#ffffff' : rampa(Math.pow(c.q / max, .55)), a = A - 1.6, v = B - .8, h = c.h, Y = f1
    let o = `<g transform="translate(${f1(c.x)} ${f1(c.y)})"><use href="#lote"${c === hoje ? ' stroke="#fff" stroke-width="2.5"' : ''}/>`
    if (c.q) {
      const R = volta + .3 + lista.indexOf(c) / lista.length * 1.05, p = c.pousa, s2 = '.3 0 .7 1'
      o += (animado ? `<text y="${Y(B + 4.6)}" font-size="13" font-weight="700" fill="#4dff95" text-anchor="middle">0</text>` : '') + `<g clip-path="url(#solo)"><g class="bloco" data-q="${c.q}">` +
        // mola amortecida: afunda, volta um pouco, assenta e some
        (animado ? `<animateTransform attributeName="transform" type="translate" ${dur} calcMode="spline" keySplines="0 0 1 1;0 0 1 1;${s2};${s2};${s2};${s2};0 0 1 1;.2 .8 .4 1;${s2};0 0 1 1" keyTimes="${[0, p, p + CONTATO, p + .17, p + .27, p + .35, p + .42, R, R + .2, R + .34, DUR].map(kt).join(';')}" values="0 0;0 0;0 ${Y(h)};0 ${Y(h * .6)};0 ${Y(h)};0 ${Y(h * .86)};0 ${Y(h)};0 ${Y(h)};0 ${Y(-h * .2)};0 0;0 0"/><animate attributeName="opacity" ${dur} keyTimes="${[0, p + .4, p + .46, R, R + .04, DUR].map(kt).join(';')}" values="1;1;0;0;1;1"/>` : '') +
        `<path d="M${Y(-a)} ${Y(B - h)}L0 ${Y(B + v - h)}V${Y(B + v)}L${Y(-a)} ${Y(B)}Z" fill="${mix(topo, '#000000', .34)}"/><path d="M${Y(a)} ${Y(B - h)}L0 ${Y(B + v - h)}V${Y(B + v)}L${Y(a)} ${Y(B)}Z" fill="${mix(topo, '#000000', .6)}"/><path d="M0 ${Y(B - v - h)}L${Y(a)} ${Y(B - h)}L0 ${Y(B + v - h)}L${Y(-a)} ${Y(B - h)}Z" fill="${topo}"/><path d="M${Y(-a)} ${Y(B - h)}L0 ${Y(B + v - h)}L${Y(a)} ${Y(B - h)}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.2"/>` +
        '</g></g>'
    }
    return o + '</g>'
  }
  let base = `<path d="${poli(P(0, 7 * T, T - 1), P(N, 7 * T, T - 1), P(N, 0, 0), P(0, 0, 0))}" fill="#1dbf62" opacity=".2" filter="url(#borra)" transform="translate(0 ${LAJE + 14})"/>`
  for (let dg = 0; dg < T; dg++) {
    const l0 = 7 * dg, l1 = l0 + 7, a = P(0, l0, dg), b = P(N, l0, dg), c = P(N, l1, dg), e = P(0, l1, dg), ult = dg === T - 1, alto = ult ? LAJE : RISE, fundo = (T - 1 - dg) * RISE + LAJE, dn = ([x, y], v) => [x, y + v]
    base += `<path d="${poli(c, b, dn(b, fundo), dn(c, fundo))}" fill="#0a150f"/><path d="${poli(e, c, dn(c, alto), dn(e, alto))}" fill="url(#frente)"/><path d="${poli(a, b, c, e)}" fill="#0a110d"/>`
    for (const [m, o] of porMes) if (o.dg === dg) { const i = Math.max(0, o.ini), f = Math.min(N, o.fim), meio = (i + f) / 2, [x, y] = P(meio, l1, dg)
      if (i > .3) base += `<path d="M${pt(P(i, l1, dg))}v${alto}" stroke="#35e07d" stroke-opacity=".45" stroke-width="1.5"/>`
      base += `<g transform="matrix(1 .5 0 1 ${f1(x)} ${f1(y)})" text-anchor="middle" font-weight="700"><text y="21" font-size="18" fill="#fff">${MESES[+m.slice(5) - 1].slice(0, 3)}</text><text y="40" font-size="17" fill="#4dff95">${mil(o.q)}</text></g>` }
    base += `<path d="M${pt(e)}L${pt(c)}L${pt(b)}" fill="none" stroke="#35e07d" stroke-width="2" stroke-linejoin="round"/>` + lista.filter(c => c.dg === dg).sort((p, q) => p.lin - q.lin || p.col - q.col).map(desenhaBloco).join('')
  }
  // escadas: telescópicas, encostadas na face da frente do bloco
  const escadas = !animado ? '' : lista.filter(c => c.escada).map(c => {
    const [t0, t1] = c.sobe, L = c.h + 9, dx = A * .2, n = Math.max(3, Math.round(L / 8)), rx = 6, ry = 3
    let deg = ''; for (let i = 1; i < n; i++) { const k = i / n; deg += `M${f1(dx * k - rx)} ${f1(-L * k - ry - B * .1 * k)}l${2 * rx} ${2 * ry}` }
    const trilho = s => `M${s * rx} ${s * ry}l${f1(dx)} ${f1(-L - B * .1)}`
    return `<g transform="translate(${f1(c.x - A * .72)} ${f1(c.y + B * 1.72)})"><g transform="scale(1 0)" opacity="0"><animate attributeName="opacity" ${dur} calcMode="discrete" keyTimes="${[0, t0 + .06, t1 + .18, DUR].map(kt).join(';')}" values="0;1;0;0"/><animateTransform attributeName="transform" type="scale" ${dur} keyTimes="${[0, t0 + .06, t0 + .3, t0 + .4, t0 + .48, t1, t1 + .18, DUR].map(kt).join(';')}" values="1 0;1 0;1 1.12;1 .96;1 1;1 1;1 0;1 0"/><path d="${trilho(-1)}${trilho(1)}${deg}" fill="none" stroke="#04140a" stroke-width="6" stroke-linecap="round"/><path d="${deg}" stroke="#4dff95" stroke-width="2.6"/><path d="${trilho(-1)}${trilho(1)}" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></g></g>`
  }).join('')

  const valores = !animado ? '' : lista.filter(c => c.q).map(c => { const p = c.pousa, rec = c.data === d.recorde.data, k = [0, p, p + .06, p + .34, p + .48, DUR].map(kt).join(';'), x = c.x + 34, y = c.y - c.h - 6
    return `<text x="${f1(x)}" y="${f1(y)}" font-size="${rec ? 34 : 25}" font-weight="800" fill="${rec ? '#4dff95' : '#fff'}" stroke="#04140a" stroke-width="5" stroke-linejoin="round" paint-order="stroke" opacity="0">+${c.q}<animate attributeName="opacity" ${dur} keyTimes="${k}" values="0;0;1;1;0;0"/><animate attributeName="y" ${dur} keyTimes="${k}" values="${[y, y, y - 12, y - 24, y - 32, y].map(f1).join(';')}"/></text>` }).join('')

  // ── estilhaços: cubinhos com a mesma gravidade, em dois grupos que se revezam
  const VX = [-92, -36, 42, 98], AP = [20, 38, 32, 16]
  const cacos = !animado ? '' : pools.map(pool => { const pos = [[0, -99, -99]]; pool.forEach(([tm, c]) => pos.push([tm, c.x, c.y + B - c.h * .4])); pos.push([DUR, -99, -99])
    return `<g>${anima('animateTransform', 'transform', pos, k => pt([k[1], k[2]]), 'type="translate" calcMode="discrete"')}${VX.map((vx, i) => { const mov = [[0, 0, 0]], vis = [[0, 0]]
      pool.forEach(([tm, c]) => { const e = .7 + Math.min(1, c.q / max * 2) * .8, ap = AP[i] * e, a = Math.sqrt(2 * ap / g) , z = Math.sqrt(2 * (ap + 10) / g); mov.push([tm, 0, 0], [tm + a, vx * a * e, -ap, 'sobe'], [tm + a + z, vx * (a + z) * e, 10, 'cai']); vis.push([tm, 1], [tm + a + z, 0]) }); mov.push([DUR, 0, 0]); vis.push([DUR, 0])
      return `<g opacity="0">${anima('animate', 'opacity', vis, k => k[1], 'calcMode="discrete"')}<g>${anima('animateTransform', 'transform', mov, k => pt([k[1], k[2]]), `type="translate" ${curvas(mov)}`)}<use href="#caco" transform="scale(1.1)"/></g></g>` }).join('')}</g>` }).join('')

  // ── Bit: quadros renderizados em 3D
  const E = .56, bit = `<g id="bit" transform="translate(${f1(prim.x)} ${f1(prim.y)})">${anima('animateTransform', 'transform', chao, k => pt([k[1], k[2]]), 'type="translate"')}<g transform="translate(0 ${B})"><ellipse rx="13" ry="6" fill="#000" opacity=".5"/><g>${anima('animateTransform', 'transform', pulo, k => '0 ' + f1(k[1]), `type="translate" ${curvas(pulo)}`)}<g>${anima('animateTransform', 'transform', forma, k => k[1] + ' ' + k[2], 'type="scale"')}<g transform="scale(${E}) translate(-80 -136)" clip-path="url(#janela)"><g transform="translate(${-13 * 160} 0)">${anima('animateTransform', 'transform', quadro, k => -160 * k[1] + ' 0', 'type="translate" calcMode="discrete"')}<image href="data:image/webp;base64,${BIT}" width="2880" height="176" preserveAspectRatio="none" style="image-rendering:optimizeQuality"/></g></g></g></g></g></g>`

  // ── painel
  const X = 1240, PX = X - 4 * 42, digitos = [1000, 100, 10, 1].map((p, i) => { const a = []; for (const [tm, v] of placar) { const n = Math.floor(v / p) % 10; if (!a.length || a.at(-1)[1] !== n) a.push([tm, n]) } if (a.at(-1)[0] < DUR) a.push([DUR, a.at(-1)[1]])
    return `<g transform="translate(${PX + 3 + i * 42} 196)"><rect width="39" height="52" rx="8" fill="#0f1b14" stroke="#24643f"/><g clip-path="url(#visor)"><g>${anima('animateTransform', 'transform', a, k => `0 ${-52 * k[1]}`, 'type="translate" calcMode="discrete"')}${Array.from({ length: 10 }, (_, n) => texto(19.5, 39 + n * 52, n, 36, '#fff', 800, 'middle')).join('')}</g></g></g>` }).join('')
  const L = d.linguagens.slice(0, 6), RR = 76, cx = 128, cy = H - 138, per = 2 * Math.PI * RR; let ac = 0
  const langs = L.map((l, i) => { const n = l.pct / 100 * per, y = cy - (L.length - 1) * 14.5 + i * 29 + 6, o = `<circle cx="${cx}" cy="${cy}" r="${RR}" fill="none" stroke="${TONS[i]}" stroke-width="28" stroke-dasharray="${f1(Math.max(1.5, n - 2.5))} ${f1(per)}" stroke-dashoffset="${f1(-ac)}" transform="rotate(-90 ${cx} ${cy})"/><circle cx="252" cy="${f1(y - 6)}" r="6.5" fill="${TONS[i]}"/>` + texto(268, y, l.nome, 18, '#fff', 600) + texto(434, y, pct(l.pct), 17, '#a9bdb1', 500, 'end'); ac += n; return o }).join('')
  const [hx, hy] = [hoje.x, hoje.y + B], feixe = `<path d="M${f1(hx - A)} ${f1(hy)}L${f1(hx)} ${f1(hy + B)}L${f1(hx + A)} ${f1(hy)}V${f1(hy - 80)}H${f1(hx - A)}Z" fill="url(#feixe)"/><g transform="translate(${f1(hx + A + 34)} ${f1(hy + 2)})"><rect x="-28" y="-16" width="56" height="26" rx="13" fill="#fff"/><text y="3" font-size="17" font-weight="800" fill="#04140a" text-anchor="middle">hoje</text></g>`
  const desc = `${mil(d.total)} contribuições nos últimos 12 meses, ${d.ativos} dias ativos, recorde de ${max} em ${br(d.recorde.data)}. O robô Bit pula em cada dia, de ${br(prim.data)} até hoje, e zera as contribuições.`
  return { fim, DUR, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${desc}"><title>${desc}</title>
<style>text{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Ubuntu,Helvetica,Arial,sans-serif}</style>
<defs><radialGradient id="ceu" cx=".5" cy=".5" r=".5"><stop stop-color="#0b1a11"/><stop offset="1" stop-color="#000"/></radialGradient><linearGradient id="frente" x2="0" y2="1"><stop stop-color="#1a3024"/><stop offset="1" stop-color="#0d1912"/></linearGradient><linearGradient id="feixe" x2="0" y2="1"><stop stop-color="#4dff95" stop-opacity="0"/><stop offset="1" stop-color="#4dff95" stop-opacity=".3"/></linearGradient><filter id="borra" x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation="18"/></filter><clipPath id="visor"><rect width="39" height="52"/></clipPath><clipPath id="janela"><rect width="160" height="176"/></clipPath><clipPath id="solo"><path d="M${-A} -90V${B}L0 ${2 * B}L${A} ${B}V-90Z"/></clipPath><clipPath id="quadro"><rect width="${W}" height="${H}"/></clipPath><path id="lote" d="M0 .9L${f1(A - 1.6)} ${B}L0 ${f1(2 * B - .9)}L${f1(1.6 - A)} ${B}Z" fill="#1a2820"/><g id="caco"><path d="M0 -5L5 -2.500L0 0L-5 -2.500Z" fill="#b8ffd4"/><path d="M-5 -2.500L0 0V5L-5 2.500Z" fill="#2fdc78"/><path d="M5 -2.500L0 0V5L5 2.500Z" fill="#138a45"/></g></defs>
<g clip-path="url(#quadro)"><rect width="${W}" height="${H}" fill="url(#ceu)"/>
${texto(X, 100, mil(d.total), 88, '#4dff95', 800, 'end', 'letter-spacing="-2.5"')}${texto(X, 134, 'contribuições em 12 meses', 22, '#fff', 600, 'end')}${texto(X, 162, `${d.ativos} dias ativos, recorde de ${max} em ${br(d.recorde.data)}`, 18, '#a9bdb1', 500, 'end')}${animado ? texto(PX - 12, 229, 'zeradas pelo Bit', 18, '#fff', 600, 'end') + digitos : ''}${langs}
${base}${feixe}${escadas}${cacos}${bit}${valores}</g>
</svg>
` }
}

const d = await buscar()
for (const [nome, animado] of [['contribuicoes', true], ['contribuicoes-parado', false]]) {
  const { svg, fim, DUR } = desenhar(d, animado), arq = join(saida, nome + '.svg')
  writeFileSync(arq, svg); console.log(`${arq}  (${Math.round(Buffer.byteLength(svg) / 1024)} KB)${animado ? `, percurso de ${fim.toFixed(0)} s, ciclo de ${DUR.toFixed(1)} s` : ''}`)
}
