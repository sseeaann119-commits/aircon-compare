// 把能源署的冷氣資料檔（data/raw_aircon.csv）整理成網頁用的 data.js。
// 用法：node build_data.js [資料確認日期 YYYY-MM-DD]
// 來源格式變了、或不合理的資料太多，就停止並顯示中文錯誤，不產生新的 data.js。
const fs = require('fs');
const path = require('path');

const EXPECTED_HEADER =
  '項次,公司中文全名,型號,冷氣季節性能因數CSPF標示值,能源效率等級,額定冷氣能力標示值(kW),額定冷氣能力消耗電功率標示值(kW),冷氣機機組構成方式,核准日期';

// 不合理資料超過這個比例，就當作來源檔出問題，整批不發布。
const MAX_REJECT_RATIO = 0.02;

// 檢查單筆資料；合理回傳 null，不合理回傳中文原因。
function rejectReason(r) {
  if (!r.company || !r.model) return '公司或型號空白';
  if (!(r.cspf >= 2 && r.cspf <= 13.5)) return 'CSPF 不在 2～13.5 之間';
  if (![1, 2, 3, 4, 5].includes(r.grade)) return '能源效率等級不是 1～5';
  if (!(r.cap >= 1 && r.cap <= 100)) return '冷氣能力不在 1～100 kW 之間';
  if (!(r.power > 0)) return '耗電功率不是正數';
  const ratio = r.cap / r.power;
  if (!(ratio >= 2 && ratio <= 10)) return '冷氣能力÷耗電功率不在 2～10 之間（疑似單位或數字填錯）';
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(r.date)) return '核准日期格式不對';
  return null;
}

// 解析整份 CSV 文字，回傳 { rows, rejected }。標題列不符就丟出錯誤。
function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n').filter((l) => l !== '');
  if (lines[0] !== EXPECTED_HEADER) {
    throw new Error('來源檔的標題列和預期不同，可能是政府改了格式。實際標題列：' + lines[0]);
  }
  const rows = [];
  const rejected = [];
  for (const line of lines.slice(1)) {
    const c = line.split(',');
    if (c.length !== 9) {
      rejected.push({ line, reason: '欄位數不是 9 個' });
      continue;
    }
    const r = {
      company: c[1].trim(),
      model: c[2].trim(),
      cspf: Number(c[3]),
      grade: Number(c[4]),
      cap: Number(c[5]),
      power: Number(c[6]),
      type: c[7].trim(),
      date: c[8].trim(),
    };
    const reason = rejectReason(r);
    if (reason) rejected.push({ line, reason });
    else rows.push(r);
  }
  if (rows.length === 0) throw new Error('來源檔沒有任何可用的資料。');
  const ratio = rejected.length / (rows.length + rejected.length);
  if (ratio > MAX_REJECT_RATIO) {
    throw new Error(
      `不合理的資料有 ${rejected.length} 筆，佔 ${(ratio * 100).toFixed(1)}%，超過上限 ${MAX_REJECT_RATIO * 100}%，停止更新。`
    );
  }
  return { rows, rejected };
}

function main() {
  const dir = __dirname;
  const rawPath = path.join(dir, 'data', 'raw_aircon.csv');
  const text = fs.readFileSync(rawPath, 'utf8');
  const { rows, rejected } = parseCsv(text);
  // 資料確認日期：update_data.js 會把當天日期傳進來；自己手動執行時用原始檔的存檔日期。
  const fetchedDate = process.argv[2] ||
    fs.statSync(rawPath).mtime.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });

  const types = [...new Set(rows.map((r) => r.type))];
  const out = {
    source: '經濟部能源署「無風管空氣調節機能源效率分級標示登錄資訊」',
    sourceUrl: 'https://data.gov.tw/dataset/16451',
    license: '政府資料開放授權條款－第1版',
    fetchedDate,
    types,
    // 每筆：[公司, 型號, CSPF, 等級, 冷氣能力kW, 耗電功率kW, 機型種類編號, 核准日期]
    rows: rows.map((r) => [r.company, r.model, r.cspf, r.grade, r.cap, r.power, types.indexOf(r.type), r.date]),
  };
  fs.writeFileSync(path.join(dir, 'data.js'), 'window.AIRCON_DATA = ' + JSON.stringify(out) + ';\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'data', 'rejected.csv'),
    '\uFEFF原因,原始資料\n' + rejected.map((x) => `"${x.reason}","${x.line.replace(/"/g, '""')}"`).join('\n') + '\n',
    'utf8'
  );
  console.log(`完成：可用 ${rows.length} 筆，擋下 ${rejected.length} 筆（明細在 data/rejected.csv），資料日期 ${fetchedDate}`);
}

module.exports = { parseCsv, EXPECTED_HEADER };
if (require.main === module) main();
