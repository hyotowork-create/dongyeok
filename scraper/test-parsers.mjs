// 수집기 점검 — 네트워크 없이 fixtures/의 표본으로 파서·정규화·robots 해석을 확인한다.
//   node scraper/test-parsers.mjs
// 사이트 구조가 바뀌어 수집이 0건이 되면, 표본을 새로 저장하고 이 점검부터 맞춘다.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { Http, isNotJob, classifyPositions, parseSalary, parseRobots, robotsAllows, robotsDelayMs, normRegion, overseasTitle, regionFromTitle, settleRegion, extractChurch, extractPositions, cleanTitle, titleKey, parseDate, areaOf, parseAddress, parseInfo, dropVanished, sourceAlerts, markZero, runSummary } from './lib.mjs';
import chongshin from './sources/chongshin.mjs';
import mtu from './sources/mtu.mjs';
import godpeople from './sources/godpeople.mjs';
import puts from './sources/puts.mjs';
import seminaries from './sources/seminaries.mjs';
import denominations from './sources/denominations.mjs';
const S = id => [...seminaries, ...denominations].find(x => x.id === id);

const fx = name => readFile(new URL('./fixtures/' + name, import.meta.url), 'utf8');
const fakeHttp = text => ({ request: async () => text });
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => { n++; console.log('✓', name); });

await t('robots: 전체 금지', () => {
  const g = parseRobots('User-Agent: Googlebot\nAllow: /www/board/\n\nUser-Agent: *\nDisallow: /\nDisallow: /www/board/');
  assert.equal(robotsAllows(g, '/www/board/list.asp'), false);
  assert.equal(robotsAllows(g, '/www/board/list.asp', 'Googlebot'), true);
});
await t('robots: 일부 금지·빈 Disallow·공백 콜론', () => {
  const g = parseRobots('User-agent: *\nDisallow: /ajax/\nDisallow: /m/\n');
  assert.equal(robotsAllows(g, '/ajax_file.php'), true);
  assert.equal(robotsAllows(g, '/ajax/x.php'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow:'), '/a'), true);
  assert.equal(robotsAllows(parseRobots('User-agent : *\nDisallow : /'), '/a'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow: /*.pdf$'), '/a/b.pdf'), false);
  // 고려신대원(12/7): 쪽 번호 목록만 금지, 첫 화면·글은 허용, Crawl-delay 5초(Baidu 전용 규칙은 무시)
  const kts = parseRobots('User-agent: *\nDisallow: /*?*page=\nDisallow: /*&page=\nCrawl-delay: 5\n\nUser-agent: Baiduspider\nDisallow: /');
  assert.equal(robotsAllows(kts, '/home/pinvit?page=1'), false);
  assert.equal(robotsAllows(kts, '/home/pinvit'), true);
  assert.equal(robotsAllows(kts, '/home/pinvit/1234'), true);
  assert.equal(robotsDelayMs(kts), 5000);
  assert.equal(robotsDelayMs(parseRobots('User-agent: *\nDisallow: /x')), 0);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow: /*.pdf$'), '/a/b.pdf?x=1'), true);
});
await t('지역 정규화', () => {
  assert.equal(normRegion('경기 군포시 부곡동'), '경기');
  assert.equal(normRegion('전남광주통합특별시 북구 신용동'), '광주');
  assert.equal(normRegion('전남광주통합특별시 목포시'), '전남');
  assert.equal(normRegion('충청남도 천안시'), '충남');
  assert.equal(normRegion('서울 외'), '서울');
  assert.equal(normRegion('서울남/강남'), '서울');
  assert.equal(normRegion('남양주 주평강교회에서'), '경기');
  assert.equal(normRegion('초교파'), null);
  for (const x of ['해외남미파라과이) 남, 여 교역자를 청빙합니다.', '[해외] 칠레소망교회 사역자를 모십니다.', '[인도네시아 반둥한인반석교회] 사역자(파트) 청빙 공고', '미국라스베가스 안디옥교회에서 담임목사님을 청빙합니다', '캐나다 캘거리 벧엘장로교회 2027년 동역자 청빙'])
    assert.equal(overseasTitle(x), true, x);
  for (const x of ['[경기도 부천시] 부천열방교회', '남양주 주평강교회에서', '해외선교부 담당 전도사 모집'.replace('해외선교부', '선교부')])
    assert.equal(overseasTitle(x), false, x);
  assert.equal(areaOf('경기 성남시 분당구 금곡동'), '경기 성남시');
  assert.equal(regionFromTitle('덕신제일교회(울산) 부목사 청빙'), '울산');
  assert.equal(regionFromTitle('(합동) 인천 수봉산교회에서 유치부 사역자를 모십니다'), '인천');
  assert.equal(regionFromTitle('새서울교회 사역자 청빙'), null);
  const settled = (title, region, addr, area = null) => { const it = { title, region, addr, area }; settleRegion(it); return it.region; };
  assert.equal(settled('파트 사역자를 모십니다', '서울', '경기 고양시 덕양구 향기로 1'), '경기');            // 갓피플 「서울 외」
  assert.equal(settled('서울강남노회 한빛교회 부목사 청빙', '서울', '경기 용인시 기흥구 이현로 1'), '경기');   // 노회 이름은 지역이 아님
  assert.equal(settled('천안 한빛교회 전도사 청빙', '충남', '경기 수원시 영통구 매영로 1'), '충남');          // 제목 지명과 맞으면 유지
  assert.equal(settled('전도사 청빙', '서울', '경기 수원시 영통구 매영로 1', '서울 강남구'), '서울');         // 원문 소재지 칸 유지
  assert.equal(settled('한인교회 전도사 청빙', '해외', '경기 수원시 영통구 매영로 1'), '해외');
  assert.equal(settled('부목사 청빙', null, undefined), null);
});
await t('교회명·직책·제목', () => {
  assert.equal(extractChurch('(끌어올림) 양문교회(경기도 군포시 부곡동)에서 전임 사역자를 모십니다.'), '양문교회');
  assert.equal(extractChurch('[서울/서대문] 창천교회에서 함께 사역할 전도사님을 모십니다.'), '창천교회');
  assert.equal(extractChurch('본교회에서 사역자를 모십니다'), null);
  assert.deepEqual(extractPositions('동도교회와 함께 할 여교역자(심방전도사)를 모십니다.'), ['심방전도사']);
  assert.ok(extractPositions('유치부, 아동2부 교역자 청빙').includes('교육전도사'));
  assert.ok(extractPositions('부목사님 또는 전임전도사님을 청빙합니다').includes('부목사'));
  assert.equal(cleanTitle('(끌어올림) 양문교회 청빙'), '양문교회 청빙');
  // 제목 끝에 붙어 온 「글쓴이 이름 날짜 …」는 잘라 냄(12/21) — 이름은 가짜
  assert.equal(cleanTitle('함께 동역할 전임사역자를 모십니다. 글쓴이 홍길동 날짜 2026-12-10…'), '함께 동역할 전임사역자를 모십니다.');
  assert.equal(cleanTitle('가나교회 부목사 청빙 작성자: 홍길동 작성일 2026.12.10 11:39'), '가나교회 부목사 청빙');
  assert.equal(cleanTitle('가나교회 부목사 청빙 글쓴이 홍길동…'), '가나교회 부목사 청빙');
  assert.equal(cleanTitle('글쓴이 교회에서 부목사 청빙합니다'), '글쓴이 교회에서 부목사 청빙합니다');
  assert.equal(titleKey('[끌어올림] 양문교회 청빙'), titleKey('양문교회  청빙'));
  assert.equal(parseDate('15:05', '2026-10-07'), '2026-10-07');
  assert.equal(parseDate('2026.10.05'), '2026-10-05');
  assert.equal(parseDate('12-30', '2026-10-07'), '2025-12-30');
  assert.equal(parseDate('12-03(목)', '2026-12-04'), '2026-12-03');   // 요일이 붙어도 오늘로 읽지 않음
  assert.equal(parseDate('15:34', '2026-12-04'), '2026-12-04');
});
await t('총신대 파서 — 개인정보 필드 없음', async () => {
  const items = await chongshin.collect({ http: fakeHttp(await fx('chongshin.json')) });
  assert.ok(items.length >= 5);
  assert.ok(items.every(i => i.title && i.url.includes('board_content_id=') && /^\d{4}-\d{2}-\d{2}$/.test(i.date)));
  assert.ok(items.some(i => i.closed));
  for (const i of items) for (const k of Object.keys(i)) assert.ok(!['phone', 'email', 'senior_pastor', 'address'].includes(k), k);
});
await t('감신대 파서', async () => {
  const items = await mtu.collect({ http: fakeHttp(await fx('mtu.html')) });
  assert.ok(items.length >= 4, 'rows ' + items.length);
  assert.ok(items.every(i => i.url.startsWith('https://www.mtu.ac.kr/mtu/board/view.do?mId=162&brdIdx=')));
});
await t('갓피플 파서', async () => {
  const items = await godpeople.collect({ http: fakeHttp(await fx('godpeople.html')) });
  assert.ok(items.length >= 4, 'rows ' + items.length);
  assert.ok(items.every(i => i.church && i.url.includes('rc_idxx=')));
  assert.ok(items.some(i => i.tags.length));
});
await t('장신대 파서(기본 꺼짐) — 작성자 이름 버림', async () => {
  assert.equal(puts.enabled, false);
  const items = await puts.collect({ http: fakeHttp(await fx('puts.html')) });
  assert.ok(items.length >= 3, 'rows ' + items.length);
  assert.ok(items.every(i => !i.church.includes('/')));
});
await t('영남신대 — 목록의 양식에서 교회·주소·부서', async () => {
  const items = await S('ytus').collect({ http: fakeHttp(await fx('ytus.html')) });
  assert.ok(items.length >= 3, 'rows ' + items.length);
  assert.ok(items.some(i => i.church && i.location));
  assert.ok(items.every(i => i.url.startsWith('https://www.ytus.ac.kr/board/view/trXXR/')));
});
await t('기성 총회 — 공지 제외·직책 분류·YY.MM.DD 날짜', async () => {
  const items = await S('kehc').collect({ http: fakeHttp(await fx('kehc.html')) });
  assert.equal(items.length, 4);
  assert.ok(items.every(i => /^\d{2}\.\d{2}\.\d{2}$/.test(i.date) && i.tags.length && i.url.includes('/read_post/')));
});
await t('예장통합 총회', async () => {
  const items = await S('pck').collect({ http: fakeHttp(await fx('pck.html')) });
  assert.ok(items.length >= 3, 'rows ' + items.length);   // 표본 5행 중 공지 2행은 빠져야 함
  assert.ok(items.every(i => i.url.includes('wr_id=') && !i.url.includes(':443')));
});
await t('기독정보넷 RSS — 교단만 읽고 연락처는 버림', async () => {
  const items = await S('cjob').collect({ http: fakeHttp(await fx('cjob.xml')) });
  assert.equal(items.length, 3);
  const dump = JSON.stringify(items);
  assert.ok(!/example\.com|010-0000|홍길동/.test(dump), '연락처가 남아 있음');
  assert.ok(items.some(i => i.denomination));
  assert.ok(items.every(i => !i.url.includes('&amp;')));
});
await t('모든 출처 정의가 올바름', () => {
  const all = [chongshin, mtu, godpeople, puts, ...seminaries, ...denominations];
  const ids = new Set(), shorts = new Set();
  for (const s of all) {
    assert.ok(s.id && s.short && s.name && /^https?:\/\//.test(s.home) && typeof s.collect === 'function', s.id);
    assert.ok(!ids.has(s.id) && !shorts.has(s.short), '중복 id/short: ' + s.id); ids.add(s.id); shorts.add(s.short);
  }
});
await t('직책 세분화', () => {
  const c = x => classifyPositions(x);
  assert.deepEqual(c('영광교회에서 부목사님을 청빙합니다.'), ['전임 부목사']);
  assert.deepEqual(c('도화교회 담임목사를 청빙합니다'), ['담임목사']);
  assert.ok(!c('담임목사님과 함께할 부교역자(목사) 모십니다').includes('담임목사'));
  assert.deepEqual(c('청년회(준전임) 사역자 모집'), ['준전임 전도사']);
  assert.ok(c('유치부, 아동2부 교역자(교육전도사, 교육목사) 청빙').includes('파트 교육전도사'));
  assert.ok(c('유치부, 아동2부 교역자(교육전도사, 교육목사) 청빙').includes('파트 목사'));
  assert.deepEqual(c('전임사역자를 모십니다.'), ['전임 전도사']);
  assert.deepEqual(c('주일 오르간 반주자 및 솔리스트 모집'), ['반주자', '솔리스트']);
  assert.deepEqual(c('방송실 간사 및 관리집사 모집'), ['방송·미디어 간사', '사찰·관리집사']);
  assert.deepEqual(c('사무간사 채용'), ['사무간사']);
});
await t('사례비 읽기 — 수당 제외·연봉 환산·전화번호 무시', () => {
  assert.deepEqual(parseSalary('사례 및 복지 ① 전임: 270만원 + @ (주거지원비 월 30만원, 점심식사비 월 30만원)').min, 270);
  const r = parseSalary('사례: 재학생 - 100만원 / 졸업생 - 120만원');
  assert.equal(r.min, 100); assert.equal(r.max, 120); assert.equal(r.roles.length, 2);
  assert.equal(parseSalary('연봉 3,600만원').min, 300);
  assert.equal(parseSalary('사례비: 1,500,000원 (문의 010-1234-5678)').max, 150);
  assert.equal(parseSalary('3. 사례 월 150 X 14개월(4대보험 적용)').min, 150);
  assert.deepEqual(parseSalary('사례 및 예우 교회 내규에 따름'), { note: '내규·협의' });
  assert.equal(parseSalary('80', { dedicated: true }).min, 80);
  assert.equal(parseSalary('제출서류 2부, 모집 3명, 2027년'), null);
});
await t('청빙 아닌 글 거르기', () => {
  for (const x of ['죽고싶은 심정으로 마지막 도움청합니다..제발도와주세요', '노숙중인데 제발 도와주세요', '[WILSHIRE JAY PARK 종합보험] 메디케어 보험', '서초이혼전문변호사 선택의 중요성', '3040 이렇게 목회하라! 세미나 안내_10월 16일(금) 오후 2시', '갓피플 테스트', 'TEST3', '○○룸싸롱 분위기 좋은 곳 리뷰정보', '구글찌라시로 결과 내는 포인트', '1234', '회원가입 이후 관리자의 승인 후 글쓰기가 가능합니다.', '테스트삭제예정', '사회복지사 모집 30대 에서 50대 여성 환영', '제발 도와주실분 계실까요....', '희년교회 부교역자 청빙이 완료되었습니다.', '(청빙완료) 정동교회 부교역자 청빙이 완료되었습니다.', "[M&B] 사역자 청빙 플랫폼 '청빙' 서비스 안내", '제4기 성경필사 장학생 모집 - 남가주지역', '해외 파송 선교, 사역자를 위한 제 4기 영어 설교 훈련학교', "장충렬 목사 초청 ‘5배가 전도 세미나’", '[청빙완료] 전주강림교회 유치부 파트 교역자님(교육전도사, 교육목사)을 모십니다.', '서대문 러쉬 텔그 xxxs550 구입 은평 텔 좀비담배 넴뷰탈 텔레그램 텔레 신용딜러 러쉬파퍼', '은평 러쉬파퍼 텔레 xxxs550 구매 노원 텔레그램 좀비담배 우주오일 텔그 텔 제휴딜러 좀비담배 넴뷰탈', '[민잡] 흩어진 청빙 공고를 한곳에 모았습니다', '[민잡] 여러 게시판의 청빙 공고를 한곳에 모아 두었습니다', '대학원시설관리처 야간경비 계약직 직원 모집 공고', '계약직원(환경미화) 모집 공고'])
    assert.equal(isNotJob(x), true, x);
  for (const x of ['[경기도 부천시] 부천열방교회', '테스트 기간 후 정식 임용되는 전도사 청빙', '사회복지사 자격 있는 전도사 청빙', '성광교회, 복지목회 사역자 청빙 공고', '부목사 청빙 (4대보험 가입)', 'Kindergarten Pastor (Part-time, Los Angeles)', '찬양사역 및 교육', '영진교회에서 함께 동역할 동역자를 모습니다', '수원제일교회 영어예배부 사역자 청빙공고', '[전북동노회] 전주안디옥교회에서 교육부담당(1명) 목사님을 모십니다 *교구담당청빙은 완료되었습니다', '교회를 함께 도와줄 전도사님을 구합니다', '에덴교회에서 동역자를 모십니다!(준전임 or 파트) *전임청빙완료*', '사랑의교회 관리집사(경비) 모집'])
    assert.equal(isNotJob(x), false, x);
  for (const x of ['의정부운전연수를 선택한 나의 이유', '[텔로유스] 장수 혁명은 이미 시작되었습니다', '[주성교회] 2026추계 5배가 전도축제'])
    assert.equal(isNotJob(x, 'cdaily'), true, x);
  for (const x of ['워싱턴 올네이션스 교회 - Youth, 어린이 사역…', '샌디에고 갈보리 장로교회 초등부·중등부 사…', 'Kindergarten Pastor (Part-time, Los Angeles)'])
    assert.equal(isNotJob(x, 'cdaily'), false, x);
});
await t('본문 주소·항목(지어낸 문장)', () => {
  // 학교 바닥글 주소는 건너뛰고 「교회 주소」를 고름
  assert.equal(parseAddress('목원신학교 주소 : (35349) 대전광역시 서구 도안북로 88 … 5. 교회 소재지 : 서울시 노원구 동일로 216길 47 6. 홈페이지'), '서울 노원구 동일로 216길 47');
  assert.equal(parseAddress('교회주소 : 대구 수성구 상화로4길 9 노회명 : 대구동남'), '대구 수성구 상화로4길 9');
  assert.equal(parseAddress('- 교회주소 : 경기도 부천시 원미구 역곡로 46번길 61- 홈페이지'), '경기 부천시 원미구 역곡로 46번길 61');
  assert.equal(parseAddress('3. 교회 소재지 : 충청남도 천안시 동남구 수곡1길 12-1 (가나교회)'), '충남 천안시 동남구 수곡1길 12-1');
  assert.equal(parseAddress('한빛교회(서울시 강동구 길동 소재)에서 모십니다'), '서울 강동구 길동');
  assert.equal(parseAddress('주소: 세종특별자치시 한누리대로 100'), '세종 한누리대로 100');
  assert.equal(parseAddress('교회 주소: 대전 광역시 유성구 유성대로 1709'), '대전 유성구 유성대로 1709');   // 시·도를 띄어 써도 시·군·구로 읽지 않음
  assert.equal(parseAddress('수집 항목: 이름, 주소, 연락처'), null);
  assert.equal(parseAddress('교회 주소: 미정(010-0000-0000)'), null);
  const i = parseInfo('교역자 모집 1. 자격: 강도사 이상, 만 41세 이하 2. 복지: 아파트 사택 제공, 4대 보험, 퇴직금, 식대 지급 3. 출근: 토요일·주일 4. 제출서류 : 이력서, 자기소개서, 설교 영상 링크');
  assert.deepEqual(i, { work: ['토·주일'], perks: ['사택', '4대보험', '퇴직금', '식대'], docs: ['이력서', '자기소개서', '설교(영상·원고)'], maxAge: 41 });
  assert.deepEqual(parseInfo('전임 전도사 청빙: 주 5일 근무, 사택지원비 지급'), { work: ['주5일'], perks: ['사택 보조'] });
  assert.equal(parseInfo('교역자 모집: 여름 휴가철 행사 안내'), null);
  assert.deepEqual(parseInfo('파트 전도사 모집, 출근은 주일 1회, 개인정보 수집(만 14세 미만 제외)'), { work: ['주일만'] });
  assert.equal(parseInfo('교회 소개 글입니다'), null);
});
await t('원문 목록에서 사라진 공고 빼기', () => {
  const j = (id, source, date) => [id, { id, source, date }], f = (id, date, source = 'a') => ({ id, source, date });
  const byId = new Map([j('a1', 'a', '2026-11-16'), j('a2', 'a', '2026-11-15'), j('a3', 'a', '2026-11-14'), j('a4', 'a', '2026-11-01'), j('b1', 'b', '2026-11-15'), j('m1', 'm', '2026-11-15')]);
  const fresh = [f('a1', '2026-11-16'), f('a9', '2026-11-14'), f('m2', '2026-11-10', 'm')], live = new Set(['a', 'b']);
  assert.equal(dropVanished(byId, fresh, live).gone.size, 0);              // 첫 회차는 표시만
  assert.deepEqual([...dropVanished(byId, fresh, live).gone], [['a', 1]]);  // 두 번째에 a2만: 가장 오래된 날·기간 밖·이번에 0건·맥 보충 출처는 그대로
  assert.deepEqual([...byId.keys()], ['a1', 'a3', 'a4', 'b1', 'm1']);
  const un = new Map([j('a2', 'a', '2026-11-15')]);                         // 날짜순이 아닌 목록(재공고가 옛 날짜로 위에 옴)은 손대지 않음
  for (let i = 0; i < 3; i++) dropVanished(un, [f('x', '2026-10-01'), f('a1', '2026-11-16')], live);
  assert.equal(un.size, 1);
  const many = new Map(Array.from({ length: 20 }, (_, i) => j('a' + i, 'a', '2026-11-15')));   // 한꺼번에 많이 안 보이면 멈춤
  for (let i = 0; i < 3; i++) assert.equal(dropVanished(many, [f('z', '2026-11-16'), f('y', '2026-11-01')], live).held.get('a'), 20);
  assert.equal(many.size, 20);
});
await t('고려신대원: 노회 배지 대신 글 링크', async () => {
  const kts = seminaries.find(s => s.id === 'kts');
  const html = '<div id="bo_list"><table><tbody><tr class="even"><td class="td_subject"><div class="bo_tit"><span>재공고</span><a href="https://www.kts.ac.kr/home/pinvit?nh=x" class="inv2-nh">부산노회</a> <a href="https://www.kts.ac.kr/home/pinvit/34251?page=1">가나교회에서 교역자를 모십니다</a></div></td><td class="td_datetime">2026-11-17</td></tr></tbody></table></div>';
  const [r] = await kts.collect({ http: fakeHttp(html) });
  assert.equal(r.title, '가나교회에서 교역자를 모십니다'); assert.equal(r.url, 'https://www.kts.ac.kr/home/pinvit/34251');
});
await t('[시험] 총신대 뒤쪽이 끊기면 앞쪽은 살리고 일부만 모았다고 남김', async () => {
  const page = JSON.stringify({ list: Array.from({ length: 50 }, (_, i) => ({ id: i, title: '가나교회 ' + i, registered_date: '2026-12-01' })) });
  let n = 0;
  const raws = await chongshin.collect({ http: { request: async () => { if (++n > 1) throw new Error('서울 중계 실패: 사이트 접속 실패'); return page; } } });
  assert.equal(raws.length, 50); assert.match(raws.partial, /^2쪽에서 끊김/);
  await assert.rejects(chongshin.collect({ http: { request: async () => { throw new Error('끊김'); } } }));
});
await t('서울 중계: 사이트 접속 실패만 한 번 더', async () => {
  const run = async msg => { let n = 0; const http = new Http({ delayMs: 0, relay: { hosts: new Set(['x.kr']), fetch: async () => { if (++n === 1) throw new Error(msg); return 'ok'; } } }); const r = await http.fetchRaw('https://x.kr/').catch(() => '실패'); return [r, n, http.relayRetry]; };
  assert.deepEqual(await run('서울 중계 실패: 사이트 접속 실패: http2 error'), ['ok', 2, 1]);
  assert.deepEqual(await run('서울 중계 실패: 호출 권한 없음'), ['실패', 1, 0]);
});
await t('출처 알림·요약: 일부 수집·지우기 멈춤·가려진 실패를 숨기지 않음', async () => {
  assert.deepEqual(sourceAlerts({ status: 'ok' }), []); assert.deepEqual(sourceAlerts({ status: 'off', note: 'x' }), []);
  const s = runSummary({ updatedAt: 'T', items: [], sources: [{ id: 'a', status: 'ok', partial: '2쪽에서 끊김' }, { id: 'b', status: 'ok', held: 7 }, { id: 'c', status: 'ok', failed: 'error ECONNRESET' }, { id: 'd', status: 'ok', failed: 'error 서울 중계 실패: x' }, { id: 'e', status: 'blocked', note: '403\n' }] });
  const [bad, info] = s.split(' · 참고: ');
  for (const w of ['a 일부만', 'b 목록', 'd GitHub', 'e blocked']) assert.ok(bad.includes(w), w);
  assert.ok(info.startsWith('c GitHub') && !bad.includes('c GitHub') && !s.includes('\n'));
  assert.match(runSummary({ updatedAt: 'T', items: [], sources: [{ id: 'a', status: 'ok' }] }), /문제 출처: 없음 · 참고: 없음/);
});
await t('0건 경고: 공고가 있던 출처가 「정상 0건」이면 알림', async () => {
  const items = [...Array(6)].map(() => ({ source: 'a' })).concat([{ source: 'b' }], [...Array(9)].map(() => ({ source: 'c' })));
  const st = [{ id: 'a', status: 'ok', count: 0 }, { id: 'b', status: 'ok', count: 0 }, { id: 'c', status: 'ok', count: 3, zero: 9 }, { id: 'c', status: 'off' }];
  markZero(st, items);
  assert.deepEqual(st.map(s => s.zero), [6, undefined, undefined, undefined]);
  assert.match(runSummary({ updatedAt: 'T', items: [], sources: st }), /문제 출처: a 0건 — 저장된 공고는 6건[^/]*참고: 없음/);
});
console.log(`\n${n}개 점검 통과`);
