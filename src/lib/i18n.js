// English / Korean switch (2026-12-07). The site is written in English; when Korean is on, a translation layer swaps
// every piece of text on the page (and title / placeholder / aria-label) for its Korean version from src/lib/i18n/ko.json.
// Numbers are taken out first ("Only 3 stocks" → "Only {0} stocks") so one entry covers every value.
// Tickers, company names and news headlines aren't in the dictionary, so they stay as they are.
// Mark anything that must never be translated with translate="no" (or class "notranslate").

const KEY = 'screener.lang'
const ATTRS = ['title', 'placeholder', 'aria-label']
const listeners = new Set()
let lang = 'en'
try { lang = localStorage.getItem(KEY) === 'ko' ? 'ko' : 'en' } catch { /* private window */ }
let dict = null          // { template: korean }
let observer = null
const textSrc = new WeakMap()   // text node → { src, out }
const attrSrc = new WeakMap()   // element → { [attr]: { src, out } }

export const getLang = () => lang
export const dateLocale = () => (lang === 'ko' ? 'ko-KR' : 'en-US')
export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn) }

// "Only 3 stocks · 12.5% · $1,200" → { tpl: "Only {0} stocks · {1} · {2}", vals: ["3", "12.5%", "$1,200"] }
const NUM = /[−+-]?\$?\d+(?:,\d{3})*(?:\.\d+)?(?:[%×x]|[KMBT](?![a-z]))?/g
export function templateOf(text) {
  const vals = []
  const tpl = text.replace(NUM, (m) => `{${vals.push(m) - 1}}`)
  return { tpl, vals }
}

// One piece of text → Korean, or null when the dictionary has nothing for it.
function lookup(core) {
  if (dict[core] != null) return dict[core]
  const { tpl, vals } = templateOf(core)
  const ko = dict[tpl]
  return ko == null ? null : ko.replace(/\{(\d+)\}/g, (_, i) => vals[+i] ?? '')
}
const TICK = '([A-Z][A-Z0-9.\\-]{0,9})'
// Labels that carry a ticker or a translatable name.
const PATTERNS = [
  [new RegExp(`^Add ${TICK} to the stock cart$`), (m) => `${m[1]} 종목 장바구니에 담기`],
  [new RegExp(`^Remove ${TICK} from the stock cart$`), (m) => `${m[1]} 종목 장바구니에서 빼기`],
  [new RegExp(`^Remove ${TICK}$`), (m) => `${m[1]} 빼기`],
  [new RegExp(`^Open ${TICK}$`), (m) => `${m[1]} 열기`],
  [/^Zoom into (.+)$/, (m) => { const x = deep(m[1]); return x == null ? null : `${x} 확대` }],
  [new RegExp(`^${TICK} added to your stock cart$`), (m) => `${m[1]}을(를) 종목 장바구니에 담았습니다`],
  [new RegExp(`^${TICK} removed from your stock cart$`), (m) => `${m[1]}을(를) 종목 장바구니에서 뺐습니다`],
  [/^(\S+) isn't in the screener$/, (m) => `${m[1]}은(는) 스크리너에 없습니다`],
  [/^Top opportunities in (.+)$/, (m) => { const x = deep(m[1]); return x == null ? null : `${x}의 최고 기회` }],
  [/^(.*) · CEO (.+) · ([\d,]+) employees$/, (m) => `${m[1]} · CEO ${m[2]} · 직원 ${m[3]}명`],
  [/^(\S+) operating margin vs (\S+) median of (\d+) (.+) stocks$/, (m) => `영업이익률 ${m[1]}, ${deep(m[4]) ?? m[4]} 종목 ${m[3]}개 중앙값 ${m[2]}`],
  [/^At a buy level now: (.+)\.$/, (m) => `지금 매수 구간: ${m[1]}.`],
  [/^Near their highs \(extended\): (.+)\. Buying all now means paying top-of-range prices\.$/, (m) => `고점 근처(과열): ${m[1]}. 지금 모두 사면 범위 최상단 가격을 내게 됩니다.`],
  [/^Leveraged or inverse funds \((.+)\): built for single days; held longer they can lose money even when the market ends flat\.$/, (m) => `레버리지·인버스 펀드(${m[1]}): 하루 단위용; 오래 보유하면 시장이 제자리여도 손실이 날 수 있습니다.`],
  [/^(\S+) in one sector \((.+)\): a slump in that sector hits most of the portfolio\.$/, (m) => `한 섹터(${deep(m[2]) ?? m[2]})에 ${m[1]}: 그 섹터가 부진하면 포트폴리오 대부분이 타격을 받습니다.`],
  [/^(\S+) is (\S+) of the portfolio on its own\.$/, (m) => `${m[1]} 하나가 포트폴리오의 ${m[2]}입니다.`],
  [/^Passes (the .+ screen|your ".+" screen|your screen)$/, (m) => `${screenKo(m[1])} 통과`],
  [/^Misses (the .+ screen|your ".+" screen|your screen): (.+)$/, (m) => `${screenKo(m[1])} 불충족: ${m[2].split(', ').map((x) => deep(x) ?? x).join(', ')}`],
  [/^(Passes every box of|Misses at least one box of) (.+) \(the screen last set in the Stock finder\)\. This is separate from the Buy \/ Hold \/ Sell call, which reads price and timing only\.$/,
    (m) => `${screenKo(m[2])}(종목 찾기에서 마지막으로 설정한 조건)의 ${m[1].startsWith('Passes') ? '모든 상자를 통과합니다' : '상자 중 하나 이상을 충족하지 못합니다'}. 가격과 타이밍만 보는 매수 / 보유 / 매도 판단과는 별개입니다.`],
  [new RegExp(`^${TICK} is the other share class of ${TICK}: same company, different voting rights \\(the share price can differ too\\)\\. The data provider lists only \\S+, so this page shows \\S+\\.$`),
    (m) => `${m[1]}은(는) ${m[2]}의 다른 주식 종류입니다: 같은 회사, 다른 의결권(주가도 다를 수 있음). 데이터 제공업체가 ${m[2]}만 제공하므로 이 페이지는 ${m[2]}을(를) 보여줍니다.`],
  [/^(\S+) \((.*)\) has dropped out of the data provider's stock list$/, (m) => `${m[1]} (${m[2]})은(는) 데이터 제공업체의 종목 목록에서 빠졌습니다`],
  [/^It was last updated (.+)\. This usually means it was delisted, merged, fell below \$500M, or the provider now lists a different share class\. It is listed on Data status\.$/,
    (m) => `마지막 업데이트: ${m[1]}. 보통 상장폐지, 합병, $500M 미만으로 하락, 또는 제공업체가 다른 주식 종류를 제공하게 된 경우입니다. 데이터 상태에 표시됩니다.`],
  [/^(\S+) failed to load$/, (m) => `${m[1]}을(를) 불러오지 못했습니다`],
  [/^The last data download for (\S+) failed \((.*)\)\. It is listed on Data status and will be retried automatically\.$/s,
    (m) => `${m[1]}의 마지막 데이터 다운로드가 실패했습니다 (${m[2]}). 데이터 상태에 표시되며 자동으로 다시 시도합니다.`],
  [/^(\S+) is in the stock list but has no figures yet$/, (m) => `${m[1]}은(는) 종목 목록에 있지만 아직 수치가 없습니다`],
  [/^Delete the preset "(.+)"\?$/, (m) => `"${m[1]}" 프리셋을 삭제할까요?`],
  [/^(.+): moat set to (\d+)$/, (m) => `${m[1]}: 해자를 ${m[2]}점으로 설정`],
  [/^(.+): back to the calculated moat score$/, (m) => `${m[1]}: 계산된 해자 점수로 되돌림`],
]
// "the Quality compounder screen" / 'your "My mandate" screen' / "your screen" → Korean
function screenKo(x) {
  let m = x.match(/^the (.+) screen$/)
  if (m) return `${deep(m[1]) ?? m[1]} 조건`
  m = x.match(/^your "(.+)" screen$/)
  if (m) return `내 "${m[1]}" 조건`
  return '내 조건'
}
// Dictionary first; then the ticker patterns; then "a · b · c" and "Label: a, b" built from translated parts.
function deep(core) {
  const hit = lookup(core)
  if (hit != null) return hit
  for (const [re, fn] of PATTERNS) { const m = core.match(re); if (m) { const r = fn(m); if (r != null) return r } }
  if (core.includes(' · ')) {
    const parts = core.split(' · ').map((p) => (/[A-Za-z]/.test(p) ? deep(p.trim()) : p))
    return parts.every((p) => p != null) ? parts.join(' · ') : null
  }
  const c = core.indexOf(': ')
  if (c > 0) {
    const label = lookup(core.slice(0, c))
    const items = core.slice(c + 2).split(', ').map((p) => (/[A-Za-z]/.test(p) ? deep(p.trim()) : p))
    if (label != null && items.every((p) => p != null)) return `${label}: ${items.join(', ')}`
  }
  // "Technology 41%": a known name followed by one number
  const m = core.match(/^(.+?) ([−+-]?\$?\d[\d,.]*[%×xKMBT]?)$/)
  if (m && dict[m[1]] != null) return `${dict[m[1]]} ${m[2]}`
  return null
}

export function translate(text) {
  if (lang !== 'ko' || !dict || !text) return text
  const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0]
  const core = text.trim()
  if (!core || !/[A-Za-z]/.test(core)) return text
  const ko = deep(core)
  if (ko == null) { missing.add(core); return text }
  return lead + ko + trail
}
// t('...') for strings built in code (alerts, confirm boxes) that never reach the page as text.
export const t = translate

export const missing = new Set()   // untranslated strings seen this session (window.__i18nMissing in the console)
if (typeof window !== 'undefined') { window.__i18nMissing = missing; window.__i18nTranslate = translate }

const skip = (el) => !el || el.closest?.('[translate="no"], .notranslate, script, style, textarea, code, svg text')

function doText(node) {
  if (skip(node.parentElement)) return
  const cur = node.nodeValue
  const rec = textSrc.get(node)
  if (rec && cur === rec.out) return
  const out = translate(cur)
  textSrc.set(node, { src: cur, out })
  if (out !== cur) node.nodeValue = out
}
function doAttrs(el) {
  if (skip(el)) return
  for (const a of ATTRS) {
    if (!el.hasAttribute?.(a)) continue
    const cur = el.getAttribute(a)
    const recs = attrSrc.get(el) || {}
    if (recs[a] && cur === recs[a].out) continue
    const out = translate(cur)
    recs[a] = { src: cur, out }
    attrSrc.set(el, recs)
    if (out !== cur) el.setAttribute(a, out)
  }
}
function walk(root) {
  if (root.nodeType === 3) return doText(root)
  if (root.nodeType !== 1) return
  doAttrs(root)
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = w.nextNode(); n; n = w.nextNode()) (n.nodeType === 3 ? doText(n) : doAttrs(n))
}
function restore(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { const r = textSrc.get(n); if (r && n.nodeValue === r.out) n.nodeValue = r.src; textSrc.delete(n) }
    else { const recs = attrSrc.get(n); if (recs) for (const [a, r] of Object.entries(recs)) if (n.getAttribute(a) === r.out) n.setAttribute(a, r.src); attrSrc.delete(n) }
  }
}

function start() {
  if (observer || typeof document === 'undefined') return
  walk(document.body)
  observer = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') doText(m.target)
      else if (m.type === 'attributes') doAttrs(m.target)
      else m.addedNodes.forEach(walk)
    }
  })
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
}
function stop() {
  observer?.disconnect(); observer = null
  if (typeof document !== 'undefined') restore(document.body)
}

async function loadDict() {
  if (!dict) dict = (await import('./i18n/ko.json')).default
}

export async function setLang(next) {
  lang = next === 'ko' ? 'ko' : 'en'
  try { localStorage.setItem(KEY, lang) } catch { /* private window */ }
  document.documentElement.lang = lang
  if (lang === 'ko') { await loadDict(); start() } else stop()
  listeners.forEach((fn) => fn(lang))
}

// Called once at start-up (main.jsx), before the app draws.
export async function initLang() {
  document.documentElement.lang = lang
  if (lang === 'ko') { await loadDict(); start() }
}
