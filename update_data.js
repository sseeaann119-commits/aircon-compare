// 到能源署抓最新的冷氣資料，檢查沒問題才換掉舊資料並重建 data.js。
// 用法：node update_data.js
// 任何一步有問題就停止，舊資料原封不動，原因寫在畫面上和 data/update_log.txt。
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseCsv } = require('./build_data.js');

const INDEX_URL = 'https://www.moeaea.gov.tw/ECW/populace/opendata/wHandOpenData_File.ashx?set_id=313';
const ALLOWED_HOST = /(^|\.)moeaea\.gov\.tw$/;
// 新資料筆數比上次少超過這個比例，就當作來源檔出問題。
const MAX_DROP_RATIO = 0.2;

// 從索引檔（一份小 CSV）找出真正資料檔的網址。
function pickCsvUrl(indexText) {
  const m = indexText.match(/https?:\/\/[^,\s"]+\.csv/);
  if (!m) throw new Error('索引檔裡找不到資料檔網址，可能是能源署網站維護中或改了格式。');
  const url = new URL(m[0]);
  if (url.protocol !== 'https:' || !ALLOWED_HOST.test(url.hostname)) {
    throw new Error('索引檔指向的網址不是能源署的網站，停止更新：' + m[0]);
  }
  return m[0];
}

// 新資料筆數和上次比，少太多就停止。
function checkCount(newCount, oldCount) {
  if (newCount < oldCount * (1 - MAX_DROP_RATIO)) {
    throw new Error(`新資料只有 ${newCount} 筆，比上次的 ${oldCount} 筆少超過 ${MAX_DROP_RATIO * 100}%，停止更新。`);
  }
}

async function download(url) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(60000) }); // 對方 60 秒沒回應就放棄
  } catch (e) {
    throw new Error(`連不上能源署網站或等太久沒回應：${url}（系統訊息：${(e.cause && e.cause.code) || e.message}）`);
  }
  if (!res.ok) throw new Error(`下載失敗（HTTP ${res.status}）：${url}`);
  return Buffer.from(await res.arrayBuffer()).toString('utf8');
}

// date：今天的日期，寫進 data.js 當「資料確認日期」
function runBuild(dir, date) {
  execFileSync(process.execPath, [path.join(dir, 'build_data.js'), date], { stdio: 'inherit' });
}

function todayInTaipei() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
}

async function main(dir = __dirname, get = download, build = runBuild) {
  const rawPath = path.join(dir, 'data', 'raw_aircon.csv');
  const prevPath = path.join(dir, 'data', 'raw_aircon_prev.csv');
  const csvUrl = pickCsvUrl(await get(INDEX_URL));
  const text = await get(csvUrl);
  const { rows } = parseCsv(text); // 格式不對或不合理資料太多會在這裡停止
  const oldText = fs.readFileSync(rawPath, 'utf8');
  const old = parseCsv(oldText).rows.length;
  checkCount(rows.length, old);

  fs.writeFileSync(prevPath, oldText, 'utf8'); // 留一份上次的，出事可以換回來
  try {
    fs.writeFileSync(rawPath, text, 'utf8');
    build(dir, todayInTaipei());
  } catch (e) {
    fs.copyFileSync(prevPath, rawPath); // 重建失敗：原始檔換回舊的，和還沒變的 data.js 保持一致
    throw new Error(`重建 data.js 失敗，原始檔已換回舊的。（系統訊息：${e.message}）`);
  }
  return `更新成功：上次 ${old} 筆，這次 ${rows.length} 筆${text === oldText ? '（內容和上次相同）' : ''}。`;
}

function log(line) {
  const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' });
  fs.appendFileSync(path.join(__dirname, 'data', 'update_log.txt'), `${now} ${line}\n`, 'utf8');
  console.log(line);
}

module.exports = { pickCsvUrl, checkCount, main };
if (require.main === module) {
  main().then(log, (e) => { // main 丟出的錯誤訊息都是中文，直接記下來
    log('更新失敗，舊資料保持不變。原因：' + e.message);
    process.exitCode = 1;
  });
}
