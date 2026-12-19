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
