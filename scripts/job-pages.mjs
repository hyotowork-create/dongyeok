#!/usr/bin/env node
// 검색용 정적 페이지(jobs/ · 지역 18 · 직책 17)와 sitemap.xml — 배포할 때마다 새로 만들고 저장소에는 올리지 않음
//   node scripts/job-pages.mjs _site
// 이미 공개 중인 값만 씀: 제목(담임목사 이름은 뺌)·교회·지역·직책·날짜·원문 링크
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REGIONS, POSITION_GROUPS } from '../scraper/lib.mjs';

const BASE = 'https://hyotowork-create.github.io/dongyeok/';
const MAX = 100;
const SLUG = {
  서울: 'seoul', 경기: 'gyeonggi', 인천: 'incheon', 부산: 'busan', 대구: 'daegu', 광주: 'gwangju', 대전: 'daejeon', 울산: 'ulsan', 세종: 'sejong',
  강원: 'gangwon', 충북: 'chungbuk', 충남: 'chungnam', 전북: 'jeonbuk', 전남: 'jeonnam', 경북: 'gyeongbuk', 경남: 'gyeongnam', 제주: 'jeju', 해외: 'overseas',
  '파트 교육전도사': 'part-time-jeondosa', '파트 목사': 'part-time-pastor', '준전임 전도사': 'semi-full-time-jeondosa', '전임 전도사': 'full-time-jeondosa',
  '준전임 목사': 'semi-full-time-pastor', '전임 부목사': 'associate-pastor', 담임목사: 'senior-pastor', 강도사: 'gangdosa', 심방전도사: 'visitation-jeondosa',
  반주자: 'accompanist', 솔리스트: 'soloist', 지휘자: 'conductor', 찬양인도자: 'worship-leader', 사무간사: 'office-staff', '방송·미디어 간사': 'media-staff', '사찰·관리집사': 'facility-staff', '기타 간사': 'other-staff'
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const kst = t => new Date(new Date(t).getTime() + 9 * 3600e3).toISOString().slice(0, 10);

// 「(담임목사: 홍길동)」「(홍길동 목사)」 — 검색 결과에 개인 이름이 남지 않게 괄호째 뺌
const NOT_NAME = /청빙|초빙|모집|후임|구함|[부임팀육당구]$/;
export const hideName = t => String(t || '')
  .replace(/\s*[(（[]\s*(?:담임|위임)\s*목사\s*[:：]?\s*([가-힣]\s?[가-힣]{1,3}?)\s*(?:목사)?\s*[)）\]]/g, (m, n) => NOT_NAME.test(n) ? m : '')
  .replace(/\s*[(（[]\s*([가-힣]\s?[가-힣]{1,3})\s*(담임|위임)?\s*목사\s*[)）\]]/g, (m, n, d) => NOT_NAME.test(n) || (!d && n.replace(/\s/g, '').length !== 3) ? m : '')
  .trim();

const page = ({ path, title, desc, h1, body, up, index = true }) => `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https://dongyeok.goatcounter.com; base-uri 'none'; form-action 'none'">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${index ? 'index' : 'noindex'},follow">
<link rel="canonical" href="${BASE}${path}">
<link rel="icon" href="${up}icons/icon-192.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="동역">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${BASE}${path}">
<style>
*{box-sizing:border-box}
body{margin:0;background:#f4f5fb;color:#161a33;font:16px/1.7 -apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;word-break:keep-all;overflow-wrap:anywhere}
header{background:#0e1230;color:#fff;padding:22px 0 26px}
header a{color:#ffc24b;font-weight:700;text-decoration:none}
.w{max-width:860px;margin:0 auto;padding:0 18px}
h1{font-size:25px;line-height:1.35;margin:12px 0 6px}
h2{font-size:18px;margin:30px 0 10px}
header p{margin:0;color:rgba(255,255,255,.82)}
.btn{display:inline-block;margin:20px 0 4px;padding:11px 18px;border-radius:10px;background:#ffc24b;color:#161a33;font-weight:700;text-decoration:none}
.jobs{list-style:none;margin:14px 0 0;padding:0;background:#fff;border:1px solid #d9dbe9;border-radius:12px}
.jobs li{padding:13px 16px;border-top:1px solid #e7e8f2}
.jobs li:first-child{border-top:0}
.jobs a{color:#161a33;font-weight:600;text-decoration:none}
.jobs small{display:block;color:#545974;font-size:13.5px}
.jobs small a{color:#4b33b8;text-decoration:underline}
.nav{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0;padding:0}
.nav a{display:block;padding:7px 13px;border-radius:999px;background:#fff;border:1px solid #d9dbe9;color:#2a2f55;text-decoration:none;font-size:14.5px}
a:focus-visible{outline:3px solid #7c5cff;outline-offset:2px}
footer{color:#545974;font-size:13.5px;padding:26px 0 40px}
footer a{color:#4b33b8}
</style>
</head>
<body>
<header><div class="w"><a href="${up}">동역 · 부교역자 라운지</a><h1>${esc(h1)}</h1><p>${esc(desc)}</p></div></header>
<main class="w">
${body}
</main>
<footer class="w">공고의 저작권은 각 원문 작성자와 게시판 운영 기관에 있습니다. 동역은 제목과 링크만 안내하며, 지원 조건은 반드시 원문에서 확인하세요. <a href="${up}#pg-guide">이용 안내</a></footer>
<img src="https://dongyeok.goatcounter.com/count?p=${encodeURIComponent('/dongyeok/' + path)}&amp;t=${encodeURIComponent(h1)}" alt="" width="1" height="1" referrerpolicy="no-referrer-when-downgrade" style="position:absolute;left:-9999px" aria-hidden="true">
</body>
</html>
`;

export function build(data, now = Date.now()) {
  const today = kst(now), from = kst(now - 30 * 86400e3), day = kst(data.updatedAt);
  const srcName = Object.fromEntries((data.sources || []).map(s => [s.id, s.name]));
  const seen = new Set(), jobs = [];
  for (const j of data.items) {   // 사이트와 같은 순서로 묶어야 #pg-job?id= 링크가 맞음
    const k = j.dk || j.id; if (seen.has(k)) continue; seen.add(k);
    const over = j.closed || (/^\d{4}-\d\d-\d\d$/.test(j.deadline || '') && j.deadline < today);
    if (!over && j.date >= from && /^https?:\/\//.test(j.url)) jobs.push(j);
  }
  const positions = POSITION_GROUPS.slice(0, 2).flatMap(([, l]) => l);
  const of = { region: n => jobs.filter(j => j.region === n), pos: n => jobs.filter(j => (j.positions || []).includes(n)) };
  const nav = (up, me) => [['지역별 청빙 공고', 'region', REGIONS], ['직책별 청빙 공고', 'pos', positions]].map(([h, kind, names]) =>
    `<h2>${h}</h2><ul class="nav">${names.filter(n => n !== me).map(n => `<li><a href="${up}jobs/${SLUG[n]}/">${esc(n)} ${of[kind](n).length}</a></li>`).join('')}</ul>`).join('\n');
  const row = (j, up) => `<li><a href="${up}#pg-job?id=${encodeURIComponent(j.id)}">${esc(hideName(j.title))}</a><small>${[j.church, j.area || j.region, (j.positions || []).join(', '), j.date, srcName[j.source]].filter(Boolean).map(esc).join(' · ')} · <a href="${esc(j.url)}" rel="noopener">원문</a></small></li>`;
  const list = (js, up) => js.length ? `<ul class="jobs">\n${js.slice(0, MAX).map(j => row(j, up)).join('\n')}\n</ul>` : '<p>지금은 모집 중인 공고가 없습니다. 하루 세 번 새로 모읍니다.</p>';
  const out = {}, urls = [['', day], ['jobs/', day], ['prayer/'], ['tools/sermon.html'], ['tools/transcribe/']];
  const when = `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 기준`;
  out['jobs/index.html'] = page({
    path: 'jobs/', up: '../', title: '지역별·직책별 교회 청빙 공고 | 동역', h1: '지역별·직책별 교회 청빙 공고',
    desc: `신학교·교단·기독교 사이트에 올라온 전도사·부목사·강도사 청빙 공고를 지역과 직책별로 모았습니다. 최근 30일 ${jobs.length.toLocaleString('ko-KR')}건(${when}).`,
    body: `<a class="btn" href="../#pg-jobs">조건을 골라 공고 찾기</a>\n${nav('../')}\n<h2>방금 올라온 공고</h2>\n${list(jobs.slice(0, 30), '../')}`
  });
  for (const [kind, names] of [['region', REGIONS], ['pos', positions]]) for (const n of names) {
    const js = of[kind](n), path = `jobs/${SLUG[n]}/`, index = js.length >= 3;
    const h1 = kind === 'region' ? `${n} 교회 청빙 공고` : `${n} 청빙 공고`;
    out[path + 'index.html'] = page({
      path, up: '../../', index, h1, title: `${h1}${kind === 'region' ? ' - 전도사·부목사·강도사 모집' : ' 모음'} | 동역`,
      desc: `${kind === 'region' ? `${n} 지역 교회의 전도사·부목사·강도사` : `전국 교회의 ${n}`} 모집 공고를 하루 세 번 모읍니다. 최근 30일 ${js.length.toLocaleString('ko-KR')}건(${when}).`,
      body: `<a class="btn" href="../../#pg-jobs?${kind}=${encodeURIComponent(n)}">시·군·구, 사례비로 좁혀 보기</a>\n${list(js, '../../')}${js.length > MAX ? `\n<p>최근 ${MAX}건만 보여 드립니다. 나머지는 위 단추에서 볼 수 있습니다.</p>` : ''}\n${nav('../../', n)}`
    });
    if (index) urls.push([path, day]);
  }
  out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([p, d]) => `<url><loc>${BASE}${p}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]; if (!dir) { console.error('만들 폴더를 적어 주세요: node scripts/job-pages.mjs _site'); process.exit(2); }
  const out = build(JSON.parse(readFileSync('data/jobs.json', 'utf8')));
  for (const [p, html] of Object.entries(out)) { const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); }
  console.log(`검색용 페이지 ${Object.keys(out).length - 1}개와 sitemap.xml 만듦`);
}
