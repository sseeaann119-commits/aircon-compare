// 自動測試。用法：node --test test.js
const test = require('node:test');
const assert = require('node:assert');
const { parseCsv, EXPECTED_HEADER } = require('./build_data.js');
const Calc = require('./calc.js');
const { pickCsvUrl, checkCount, main: updateMain } = require('./update_data.js');

const good = '1,上加實業有限公司,KU-80NP3,5.55,1,8.00,2.08,一對一分離式,2024/11/25';

// 產生 n 筆合理資料，用來讓不合理比例低於上限
function manyGood(n) {
  return Array.from({ length: n }, (_, i) => `${i + 1},某公司,M-${i},5.00,1,5.00,1.50,一對一分離式,2025/01/01`);
}

test('標題列和預期不同時停止', () => {
  assert.throws(() => parseCsv('項次,公司,型號\n' + good), /標題列和預期不同/);
});

test('合理的資料會保留，型號去掉多餘空白', () => {
  const { rows } = parseCsv(EXPECTED_HEADER + '\n1,某公司,NVC-112ST ,5.00,1,5.00,1.50,一對一分離式,2025/01/01');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].model, 'NVC-112ST');
});

test('耗電功率填成 1650 的資料會被擋下', () => {
  const bad = '302,大同股份有限公司,R-63DHLA,5.77,1,6.60,1650.00,一對一分離式,2024/10/29';
  const { rows, rejected } = parseCsv([EXPECTED_HEADER, ...manyGood(99), bad].join('\n'));
  assert.strictEqual(rows.length, 99);
  assert.strictEqual(rejected.length, 1);
  assert.match(rejected[0].reason, /疑似單位或數字填錯/);
});

test('高效率機種（CSPF 12.5）不會被誤擋', () => {
  const top = '2317,台灣博世舒適科技股份有限公司,RAC-22JE3,12.50,1,2.20,0.23,一對一分離式,2024/09/24';
  const { rows } = parseCsv(EXPECTED_HEADER + '\n' + top);
  assert.strictEqual(rows.length, 1);
});

test('不合理資料超過 2% 時整批停止', () => {
  const bad = '1,某公司,X,5.00,1,5.00,1650,一對一分離式,2025/01/01';
  assert.throws(() => parseCsv([EXPECTED_HEADER, ...manyGood(10), bad].join('\n')), /停止更新/);
});

test('坪數換算冷房能力', () => {
  assert.ok(Math.abs(Calc.neededKw(5, false) - 2.6) < 1e-9);
  // 頂樓或西曬：台電的算法是每坪 500 kcal/h ≒ 0.58 kW
  assert.ok(Math.abs(Calc.neededKw(5, true) - 2.9) < 1e-9);
});

test('標示年耗電量的算法和能源署登錄的官方數字相符（誤差 1 度內）', () => {
  // 三筆都是 2026-12-19 在能源署登錄頁面上看到的數字：[冷氣能力, CSPF, 年耗電量]
  const official = [[6.3, 6.74, 1111], [2.5, 6.4, 464], [4.1, 5.6, 870]];
  for (const [cap, cspf, kwh] of official) {
    assert.ok(Math.abs(Calc.labelKwh(cap, cspf) - kwh) <= 1, `${cap} kW 算出 ${Calc.labelKwh(cap, cspf)}，官方是 ${kwh}`);
  }
});

test('依使用時數換算：時數等於標示基準時，結果等於標示年耗電量', () => {
  assert.ok(Math.abs(Calc.yearlyKwh(6.3, 6.74, Calc.LABEL_HOURS / 30, 1) - Calc.labelKwh(6.3, 6.74)) < 1e-9);
});

test('電費：夏月最多 4 個月用夏月單價，其餘月份用非夏月單價', () => {
  // 600 度、開 6 個月 → 每月 100 度；4 個月 × 3.80 ＋ 2 個月 × 3.13 = 1520 + 626 = 2146
  assert.ok(Math.abs(Calc.seasonCost(600, 6, 3.8, 3.13) - 2146) < 1e-9);
  // 只開 3 個月 → 全部算夏月
  assert.ok(Math.abs(Calc.seasonCost(300, 3, 3.8, 3.13) - 1140) < 1e-9);
});

test('資料幾天沒更新', () => {
  assert.strictEqual(Calc.daysSince('2026-12-19', new Date('2026-12-19T15:00:00+08:00')), 0);
  assert.strictEqual(Calc.daysSince('2026-12-19', new Date('2027-02-17T09:00:00+08:00')), 60);
});

test('更新資料：成功時把今天的日期交給重建程式', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aircon-test-'));
  fs.mkdirSync(path.join(dir, 'data'));
  const text = [EXPECTED_HEADER, ...manyGood(100)].join('\n');
  fs.writeFileSync(path.join(dir, 'data', 'raw_aircon.csv'), text, 'utf8');
  const download = async (url) => (url.includes('set_id') ? 'x,y,https://ea03.moeaea.gov.tw/a.csv,20250909,' : text);
  let got;
  await updateMain(dir, download, (d, date) => { got = date; });
  assert.match(got, /^\d{4}-\d{2}-\d{2}$/);
  fs.rmSync(dir, { recursive: true });
});

test('更新資料：從索引檔找出資料檔網址', () => {
  const index = '\uFEFF所屬機關,FileName(檔案名稱),FileUrl(檔案連結),CreateDate(建立日期),備註\n' +
    '經濟部能源署,無風管空氣調節機能源效率分級標示登錄資訊,https://ea03.moeaea.gov.tw/e0410/03/gen/opendata/經濟部能源署_無風管空氣調節機114能源效率分級標示登錄資訊.csv,20250909,\n';
  assert.strictEqual(pickCsvUrl(index),
    'https://ea03.moeaea.gov.tw/e0410/03/gen/opendata/經濟部能源署_無風管空氣調節機114能源效率分級標示登錄資訊.csv');
});

test('更新資料：索引檔指向不是能源署的網址時停止', () => {
  const index = '所屬機關,FileName(檔案名稱),FileUrl(檔案連結),CreateDate(建立日期),備註\n經濟部能源署,某檔,https://example.com/a.csv,20250909,\n';
  assert.throws(() => pickCsvUrl(index), /不是能源署/);
});

test('更新資料：索引檔找不到資料檔網址時停止', () => {
  assert.throws(() => pickCsvUrl('<html>維護中</html>'), /找不到資料檔網址/);
});

test('更新資料：重建 data.js 失敗時，原始檔要換回舊的', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aircon-test-'));
  fs.mkdirSync(path.join(dir, 'data'));
  const rawPath = path.join(dir, 'data', 'raw_aircon.csv');
  const oldText = [EXPECTED_HEADER, ...manyGood(100)].join('\n');
  const newText = [EXPECTED_HEADER, ...manyGood(101)].join('\n');
  fs.writeFileSync(rawPath, oldText, 'utf8');
  const download = async (url) => (url.includes('set_id') ? 'x,y,https://ea03.moeaea.gov.tw/a.csv,20250909,' : newText);
  const build = () => { throw new Error('寫不進去'); };
  await assert.rejects(updateMain(dir, download, build), /重建 data\.js 失敗/);
  assert.strictEqual(fs.readFileSync(rawPath, 'utf8'), oldText);
  fs.rmSync(dir, { recursive: true });
});

test('更新資料：新資料筆數比上次少超過兩成時停止', () => {
  assert.throws(() => checkCount(9000, 12017), /停止更新/);
  assert.doesNotThrow(() => checkCount(11900, 12017));
  assert.doesNotThrow(() => checkCount(12500, 12017));
});

test('年耗電量與電費試算', () => {
  // 2.8 kW、CSPF 7、每天 8 小時、4 個月 → 2.8/7*8*30*4 = 384 度
  const kwh = Calc.yearlyKwh(2.8, 7, 8, 4);
  assert.ok(Math.abs(kwh - 384) < 1e-9);
  assert.ok(Math.abs(Calc.seasonCost(kwh, 4, 3.8, 3.13) - 1459.2) < 1e-9);
});

// ===== 2026-12-19 改版新增 =====
test('坪數篩選：小數誤差不會漏掉剛好符合的機型（7.5 坪要 3.9 kW）', () => {
  const need = Calc.neededKw(7.5, false); // 浮點數算出來是 3.9000000000000004
  assert.strictEqual(Calc.fitsRoom(3.9, need), true);
  assert.strictEqual(Calc.fitsRoom(3.8, need), false);
  // 上限是需要值的 1.35 倍：5 坪 → 2.6 ～ 3.51
  assert.strictEqual(Calc.fitsRoom(3.51, Calc.neededKw(5, false)), true);
  assert.strictEqual(Calc.fitsRoom(3.6, Calc.neededKw(5, false)), false);
});

test('冷房能力對坪數是偏小、合適還是偏大', () => {
  const need = Calc.neededKw(5, false);
  assert.strictEqual(Calc.fitLabel(2.2, need), 'small');
  assert.strictEqual(Calc.fitLabel(2.8, need), 'ok');
  assert.strictEqual(Calc.fitLabel(5.0, need), 'big');
});

test('型號比對：忽略大小寫、連字號、空白', () => {
  assert.strictEqual(Calc.normModel(' cu-63grh '), 'CU63GRH');
  assert.strictEqual(Calc.normModel('RAC-25HK1/RAS 25HK1'), 'RAC25HK1RAS25HK1');
  assert.strictEqual(Calc.normModel('冰點FI-28'), '冰點FI28');
});

test('排序：省電分數高到低、每年電費低到高、核准日期新到舊', () => {
  // [公司, 型號, CSPF, 等級, 冷氣能力, 耗電功率, 種類, 核准日期]
  const a = ['甲', 'A', 6, 1, 2.8, 0.7, 0, '2024/05/01']; // 2.8/6 = 0.467
  const b = ['乙', 'B', 7, 1, 3.5, 0.8, 0, '2026/01/15']; // 3.5/7 = 0.5
  const c = ['丙', 'C', 5, 2, 2.6, 0.9, 0, '2025/03/09']; // 2.6/5 = 0.52
  assert.deepStrictEqual(Calc.sortRows([a, b, c], 'cspf').map((r) => r[1]), ['B', 'A', 'C']);
  assert.deepStrictEqual(Calc.sortRows([a, b, c], 'cost').map((r) => r[1]), ['A', 'B', 'C']);
  assert.deepStrictEqual(Calc.sortRows([a, b, c], 'date').map((r) => r[1]), ['B', 'C', 'A']);
});

test('中位數', () => {
  assert.strictEqual(Calc.median([3, 1, 2]), 2);
  assert.strictEqual(Calc.median([4, 1, 2, 3]), 2.5);
});

test('各能效等級的典型值：只算符合坪數和種類的機型', () => {
  const rows = [
    ['甲', 'A', 6.0, 1, 2.8, 0.70, 0, '2024/05/01'],
    ['甲', 'B', 7.0, 1, 2.9, 0.60, 0, '2024/05/01'],
    ['甲', 'C', 8.0, 1, 3.0, 0.50, 0, '2024/05/01'],
    ['甲', 'D', 4.2, 5, 2.8, 0.90, 0, '2024/05/01'],
    ['甲', 'E', 9.9, 1, 7.2, 1.50, 0, '2024/05/01'], // 太大，不算
    ['甲', 'F', 9.9, 1, 2.8, 0.50, 1, '2024/05/01'], // 種類不同，不算
  ];
  const s = Calc.gradeStats(rows, Calc.neededKw(5, false), 0);
  assert.deepStrictEqual(s[1], { n: 3, cspf: 7.0, power: 0.60 });
  assert.deepStrictEqual(s[5], { n: 1, cspf: 4.2, power: 0.90 });
  assert.deepStrictEqual(s[3], { n: 0, cspf: null, power: null });
});

test('回本年數：省不到錢時沒有回本年數', () => {
  assert.strictEqual(Calc.paybackYears(6000, 1200), 5);
  assert.strictEqual(Calc.paybackYears(6000, 0), null);
  assert.strictEqual(Calc.paybackYears(6000, -50), null);
});

test('各品牌最省電的一款：同分的款數也要算出來', () => {
  const rows = [
    ['甲公司', 'A', 6.0, 1, 2.8, 0.7, 0, '2024/05/01'],
    ['甲公司', 'B', 7.5, 1, 2.9, 0.6, 0, '2024/05/01'],
    ['甲公司', 'C', 7.5, 1, 3.0, 0.6, 0, '2024/05/01'],
    ['乙公司', 'D', 8.1, 1, 2.8, 0.5, 0, '2024/05/01'],
  ];
  const out = Calc.bestByBrand(rows, (company) => company.replace('公司', ''));
  assert.deepStrictEqual(out.map((x) => [x.brand, x.best[1], x.ties, x.count]), [['乙', 'D', 1, 1], ['甲', 'B', 2, 3]]);
});

const KNOWN = { types: ['一對一分離式', '單體式'], brands: ['大金 DAIKIN', '日立 HITACHI'] };

test('分享連結：條件寫進去再讀出來是一樣的', () => {
  const state = { ping: 7.5, hot: true, hours: 10, months: 6, price: 3, type: '單體式', brand: '大金 DAIKIN', g1only: true, sort: 'cost' };
  const text = Calc.encodeState(state, ['CU-63GRH', 'R-63DHLA@大同股份有限公司']);
  const back = Calc.decodeState(text, KNOWN);
  assert.deepStrictEqual(back.state, state);
  assert.deepStrictEqual(back.picks, ['CU-63GRH', 'R-63DHLA@大同股份有限公司']);
});

test('分享連結：亂填或過期的值會被丟掉，勾選最多留 3 款', () => {
  const back = Calc.decodeState('ping=abc&h=99&m=0&p=9&type=不存在的種類&brand=不存在&sort=xx&g1=1&c=A&c=B&c=C&c=D', KNOWN);
  assert.deepStrictEqual(back.state, { g1only: true, hot: false });
  assert.deepStrictEqual(back.picks, ['A', 'B', 'C']);
  // 開頭帶 # 也能讀
  assert.strictEqual(Calc.decodeState('#ping=8', KNOWN).state.ping, 8);
});

test('分享連結裡的機型：找得到、同型號多家公司、已下架', () => {
  const rows = [
    ['甲公司', 'A-1', 6, 1, 2.8, 0.7, 0, '2024/05/01'],
    ['甲公司', 'X-9', 6, 1, 2.8, 0.7, 0, '2024/05/01'],
    ['乙公司', 'X-9', 7, 1, 2.8, 0.6, 0, '2024/05/01'],
  ];
  assert.strictEqual(Calc.pickToken(rows[0], rows), 'A-1');
  assert.strictEqual(Calc.pickToken(rows[2], rows), 'X-9@乙公司');
  assert.strictEqual(Calc.findPick(rows, 'A-1'), rows[0]);
  assert.strictEqual(Calc.findPick(rows, 'X-9@乙公司'), rows[2]);
  assert.strictEqual(Calc.findPick(rows, 'GONE-1'), null);
  assert.strictEqual(Calc.findPick(rows, 'X-9'), null); // 分不出是哪一家，當作找不到
});

// ===== 網頁檔案本身的檢查 =====
const fsT = require('fs');
const pathT = require('path');
const PAGES = ['index.html', 'size.html', 'hourly-cost.html', 'grade-savings.html', 'brands.html'];
const SITE = 'https://sseeaann119-commits.github.io/aircon-compare/';
const readPage = (name) => fsT.readFileSync(pathT.join(__dirname, name), 'utf8');

test('每一頁都有：資料來源聲明、導覽連結、正確的 canonical、分享預覽標記', () => {
  for (const name of PAGES) {
    const html = readPage(name);
    assert.ok(html.includes('此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出'), name + ' 缺資料來源聲明');
    assert.ok(html.includes('https://data.gov.tw/license'), name + ' 缺授權條款連結');
    for (const other of PAGES) {
      const href = other === 'index.html' ? 'href="./"' : `href="${other}"`;
      assert.ok(html.includes(href), `${name} 的導覽缺少 ${other}`);
    }
    const url = SITE + (name === 'index.html' ? '' : name);
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), name + ' 的 canonical 不對');
    assert.ok(html.includes(`<meta property="og:url" content="${url}">`), name + ' 的 og:url 不對');
    assert.ok(html.includes(`<meta property="og:image" content="${SITE}og.png">`), name + ' 缺分享預覽圖');
    assert.strictEqual((html.match(/<h1[ >]/g) || []).length, 1, name + ' 應該剛好一個 h1');
  }
});

test('每一頁的標題和描述都不重複', () => {
  const titles = PAGES.map((n) => readPage(n).match(/<title>(.*?)<\/title>/)[1]);
  const descs = PAGES.map((n) => readPage(n).match(/<meta name="description" content="(.*?)">/)[1]);
  assert.strictEqual(new Set(titles).size, PAGES.length);
  assert.strictEqual(new Set(descs).size, PAGES.length);
});

test('網站地圖剛好列出五個頁面', () => {
  const xml = readPage('sitemap.xml');
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(locs, PAGES.map((n) => SITE + (n === 'index.html' ? '' : n)).sort());
});

test('坪數對照表上的數字和公式一致', () => {
  const html = readPage('size.html');
  const cells = [...html.matchAll(/<tr data-ping="([\d.]+)"><td>.*?<\/td><td class="num">([\d.]+) kW<\/td><td class="num">([\d.]+) kW<\/td>/g)];
  assert.ok(cells.length >= 8, '對照表列數太少');
  for (const [, ping, normal, hot] of cells) {
    assert.strictEqual(normal, Calc.neededKw(Number(ping), false).toFixed(1), ping + ' 坪一般');
    assert.strictEqual(hot, Calc.neededKw(Number(ping), true).toFixed(1), ping + ' 坪頂樓西曬');
  }
});

// ===== 審查後補的測試 =====
test('分享連結：只帶部分條件也算連結；重複的機型只留一個；坪數上限和頁面一致', () => {
  const part = Calc.decodeState('#h=12&c=GONE', KNOWN);
  assert.strictEqual(part.found, true);
  assert.strictEqual(part.state.hours, 12);
  assert.strictEqual(Calc.decodeState('#faq', KNOWN).found, false);
  assert.strictEqual(Calc.decodeState('', KNOWN).found, false);
  assert.deepStrictEqual(Calc.decodeState('c=A&c=A&c=B', KNOWN).picks, ['A', 'B']);
  assert.strictEqual(Calc.decodeState('ping=' + Calc.MAX_PING, KNOWN).state.ping, Calc.MAX_PING);
  assert.strictEqual(Calc.decodeState('ping=' + (Calc.MAX_PING + 1), KNOWN).state.ping, undefined);
});

test('條件檢查：坪數、時數、月數的範圍', () => {
  assert.strictEqual(Calc.validPing(7.5), true);
  assert.strictEqual(Calc.validPing(0), false);
  assert.strictEqual(Calc.validPing(Calc.MAX_PING + 1), false);
  assert.strictEqual(Calc.validHours(24), true);
  assert.strictEqual(Calc.validHours(25), false);
  assert.strictEqual(Calc.validMonths(12), true);
  assert.strictEqual(Calc.validMonths(0), false);
});

test('顯示的冷房能力範圍不會比實際篩選的範圍寬', () => {
  // 寫出來的上下限就是篩選實際用的數字，不四捨五入
  assert.strictEqual(Calc.fitRangeText(Calc.neededKw(7.5, false)), '3.9～5.265 kW');
  assert.strictEqual(Calc.fitsRoom(5.3, Calc.neededKw(7.5, false)), false);
  assert.strictEqual(Calc.fitRangeText(Calc.neededKw(5, false)), '2.6～3.51 kW');
  // 5.5 坪要 2.86 kW：2.86 kW 的機型有被算進去，範圍下限不能寫成 2.9
  assert.strictEqual(Calc.fitsRoom(2.86, Calc.neededKw(5.5, false)), true);
  assert.strictEqual(Calc.fitRangeText(Calc.neededKw(5.5, false)), '2.86～3.861 kW');
});

test('找回勾選的機型：同一款用兩種代號寫只算一款，找不到的另外列出', () => {
  const rows = [['甲公司', 'M-1', 6, 1, 2.8, 0.7, 0, '2026-01-01'], ['乙公司', 'M-2', 6, 1, 2.8, 0.7, 0, '2026-01-01']];
  const got = Calc.resolvePicks(rows, ['M-1', 'M-1@甲公司', 'GONE-9@某公司', 'M-2']);
  assert.deepStrictEqual(got.rows, [rows[0], rows[1]]);
  assert.deepStrictEqual(got.gone, ['GONE-9']);
});
