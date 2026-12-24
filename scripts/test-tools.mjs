// Sermon Insight·기도실 소리 점검(외부 요청 없음, AI 응답은 가짜): node --test scripts/test-tools.mjs
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const node = () => ({ value: '', style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, textContent: '', innerHTML: '', files: [], focus() {}, setAttribute() {}, addEventListener(t, f) { this['on' + t] = f; } });
const R = (o, s = 200) => ({ ok: s < 400, status: s, json: async () => o });
const say = (t, x = {}) => R({ usageMetadata: { promptTokenCount: 99999 }, candidates: [{ content: { parts: [{ text: t }] }, ...x }] });
const OK = { verdict: { level: '건강', reason: 'r' }, metadata: {}, flags: [], mirror: {} };
async function sermon(tab, input, reply, model = 'gemini-3.8-flash') {
  const h = read('tools/sermon.html'), i = h.indexOf('<script>') + 8, els = {}, el = id => els[id] ??= node(), sent = [];
  const c = vm.createContext({ document: { getElementById: el, querySelectorAll: () => [] }, window: { addEventListener() {} }, localStorage: { getItem: () => '', setItem() {} }, AbortController, clearTimeout, setInterval: () => 0, clearInterval() {}, console, encodeURIComponent,
    setTimeout: (f, t) => t >= 100000 ? 0 : setTimeout(f, 0),
    fetch: async (u, o) => { if (/oembed/.test(u)) return R(null, 404); const p = JSON.parse(o.body).contents[0].parts; sent.push({ ...p[0], model: u.match(/models\/([^:]+)/)[1], config: JSON.parse(o.body).generationConfig }); return reply(p[0], sent.at(-1).model); } });
  vm.runInContext(h.slice(i, h.indexOf('</script>', i)), c);
  el('apiKey').value = 'x'; el('model').value = model; el('manualText').value = el('youtubeUrl').value = input;
  vm.runInContext(`activeInputTab = '${tab}'`, c); await c.startSermonAnalysis();
  return { engine: el('resEngine').textContent, msg: el('statusMsg').textContent, verdict: el('resVerdict').innerHTML, mirror: el('resMirror').innerHTML, sent, c, el };
}
const TEXT = '[음악] 예수님은 복음의 수고를 말씀하시고 악을 이기셨습니다. '.repeat(20), YT = 'https://youtu.be/abcdefghijk', part = '안\n' + '말씀'.repeat(200);
const yt = f => sermon('url', YT, p => p.file_data ? f(p.video_metadata.start_offset) : say(JSON.stringify(OK)));
test('원고 글자를 지우지 않음', async () => { const r = await sermon('text', TEXT, () => say(JSON.stringify(OK))); assert.match(r.sent[0].text, /^예수님은 복음의 수고를/); assert.doesNotMatch(r.sent[0].text, /\[음악\]/); assert.match(r.msg, /완료/); assert.match(r.verdict, /🟢/); });
test('판정이 빠지면 🟢로 보이지 않음', async () => { const r = await sermon('text', TEXT, () => say('{"metadata":{},"flags":[]}')); assert.match(r.msg, /판정이 빠져/); assert.equal(r.verdict, ''); });
test('거울이 빠지면 판단 없음', async () => assert.equal((await sermon('text', TEXT, () => say(JSON.stringify(OK)))).mirror.match(/판단 없음/g).length, 3));
test('54,000자는 그대로, 너무 길면 알림', async () => { assert.ok((await sermon('text', '가나다라마 '.repeat(9000), () => say(JSON.stringify(OK)))).sent[0].text.length > 53000); assert.match((await sermon('text', '가나다라마 '.repeat(20000), () => say(JSON.stringify(OK)))).verdict, /앞부분 100,000자만/); });
test('틀린 키·한도 초과를 바르게 알림', async () => { assert.match((await yt(() => R({ error: { message: 'API key not valid' } }, 400))).msg, /키가 유효하지/); assert.match((await yt(() => R({ error: {} }, 429))).msg, /한도를 넘었/); });
test('빠진·잘린·빈 구간을 결과에 알림', async () => {
  for (const f of [() => { throw new Error('network'); }, () => say(part, { finishReason: 'MAX_TOKENS' }), () => say('')]) { const r = await yt(s => s === '3000s' ? f() : say(part)); assert.match(r.msg, /일부만/); assert.match(r.verdict, /50:00~1:00:00/); }
  assert.match((await yt(() => say(part))).msg, /완료/);
  assert.match((await yt(() => { throw new Error('network'); })).msg, /일부를 듣지 못해/);
});
test('고른 모델로 판정, 받아쓰기는 기존 모델, 예비로 넘어가면 결과에 표시', async () => {
  const H = 'gemini-4-hydrogen';
  const r = await sermon('url', YT, p => p.file_data ? say(part) : say(JSON.stringify(OK)), H);
  assert.deepEqual(new Set(r.sent.filter(x => x.file_data).map(x => x.model)), new Set(['gemini-3.8-flash'])); assert.equal(r.sent.at(-1).model, H); assert.match(r.engine, /hydrogen/);
  assert.ok(r.sent.every(x => !('temperature' in x.config)));
  const f = await sermon('text', TEXT, (p, m) => m === H ? R({ error: {} }, 429) : say(JSON.stringify(OK)), H);
  assert.match(f.engine, /gemini-3\.8-flash/);
  assert.match((await sermon('text', TEXT, () => say(JSON.stringify(OK)))).engine, /gemini-3\.8-flash/);
});
test('짧은 영상(25분 뒤가 없음)은 처음부터 듣고, 비공개 영상은 그렇게 알림', async () => {
  const r = await yt(s => parseInt(s) >= 900 ? R({ error: {} }, 400) : say(part));
  assert.match(r.msg, /완료/); assert.ok(r.sent.some(x => x.video_metadata?.start_offset === '0s'));
  assert.match((await yt(() => R({ error: {} }, 400))).msg, /비공개/);
});
test('유튜브: 잘린 구간은 다시 듣고, 단추로 맞춘 구간은 다른 영상에 쓰지 않음', async () => {
  const r = await yt(s => s === '3000s' ? say(part, { finishReason: 'MAX_TOKENS' }) : say(part)), n = r.sent.length;
  await r.c.startSermonAnalysis();
  assert.deepEqual(r.sent.slice(n).filter(x => x.video_metadata).map(x => x.video_metadata.start_offset), ['3000s']);
  r.c.adjustYt(-600, 600); while (vm.runInContext('currentAbortController', r.c)) await new Promise(f => setTimeout(f, 1));
  const [a, b] = [r.el('ytStart').value, r.el('ytEnd').value]; assert.ok(a && b);
  await r.c.startSermonAnalysis(); assert.equal(r.el('ytStart').value, a);   // 같은 영상이면 유지
  r.el('youtubeUrl').value = 'https://youtu.be/zzzzzzzzzzz'; await r.c.startSermonAnalysis(); assert.equal(r.el('ytStart').value + r.el('ytEnd').value, '');
  r.el('ytStart').value = '5:00'; r.el('youtubeUrl').value = 'https://youtu.be/yyyyyyyyyyy'; await r.c.startSermonAnalysis(); assert.equal(r.el('ytStart').value, '5:00');   // 직접 적은 값은 유지
});
test('기도실: 끄면 예약된 소리도 멈추고, 오르간 없이도 종이 울림', () => {
  let now = 0, timers = [], oscs = [], date = 0, tick; const els = {}, el = id => els[id] ??= node();
  const par = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }), n = () => ({ gain: par(), frequency: par(), delayTime: par(), connect(x) { return x; } });
  class AC { get currentTime() { return now; } destination = {}; resume() {} createGain = n; createBiquadFilter = n; createDelay = n; createOscillator() { const o = { ...n(), start(t) { o.at = t; }, stop(t) { o.end = t; } }; oscs.push(o); return o; } }
  const c = vm.createContext({ window: { AudioContext: AC }, document: { getElementById: el, querySelectorAll: () => [], body: node(), documentElement: node() }, setTimeout: (f, t) => timers.push([now + t / 1000, f]), clearTimeout() {}, setInterval: f => { tick = f; return 1; }, clearInterval() {}, Math, Date: { now: () => date } });
  c.window.window = c.window; vm.runInContext(read('prayer/data.js').replace(/window\.PRAYER/g, 'globalThis.window.PRAYER') + '\n' + read('prayer/app.js'), c);
  el('go').onclick(); date = 11 * 60e3; tick(); assert.equal(oscs.length, 4);   // 종
  oscs = []; el('sound').onclick();
  for (; now < 600; now += .5) { const due = timers.filter(x => x[0] <= now); timers = timers.filter(x => x[0] > now); due.forEach(x => x[1]()); }
  assert.ok(Math.max(...oscs.map(o => o.at)) < now + 7); el('sound').onclick(); assert.ok(Math.max(...oscs.map(o => o.end)) <= now + .2);
});
test('검색용 페이지: 이름·마감·위험한 주소를 빼고 글자를 막음', async () => {
  const { build, hideName } = await import('./job-pages.mjs');
  for (const [a, b] of [['은혜교회 (담임목사: 홍길동)에서 전도사님을', '은혜교회에서 전도사님을'], ['은혜교회(홍길동 목사)에서', '은혜교회에서'], ['은혜교회(한 홍 담임목사)에서', '은혜교회에서'], ['은혜교회(담임목사 청빙)', '은혜교회(담임목사 청빙)'], ['은혜교회(전임 목사)', '은혜교회(전임 목사)'], ['은혜교회(청년부 목사)', '은혜교회(청년부 목사)']]) assert.equal(hideName(a), b);
  const j = (id, x) => ({ id, dk: id, title: id, url: 'https://a.kr/' + id, date: '2026-12-20', region: '서울', positions: ['강도사'], source: 's', ...x });
  const out = build({ updatedAt: '2026-12-24T06:00:00Z', sources: [{ id: 's', name: '출처' }], items: [j('a', { title: '<img src=x>"' }), j('b'), j('c'), j('d', { closed: true }), j('e', { deadline: '2026-12-01' }), j('f', { url: 'javascript:1' }), j('g', { date: '2026-10-01' })] }, Date.parse('2026-12-24T06:00:00Z'));
  const h = out['jobs/seoul/index.html'];
  assert.equal(h.match(/#pg-job\?id=/g).length, 3); assert.ok(h.includes('&lt;img src=x&gt;&quot;') && !h.includes('<img src=x>') && !h.includes('javascript:'));
  assert.match(out['sitemap.xml'], /jobs\/seoul\//); assert.doesNotMatch(out['sitemap.xml'], /jobs\/busan\//); assert.match(out['jobs/busan/index.html'], /noindex/);
  assert.ok(Object.keys(out).every(p => !p.includes('undefined')));
});
