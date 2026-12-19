// 試算公式（網頁和測試共用）。所有結果都是估算，不是官方數字。
(function (root) {
  // 每坪所需冷氣能力（kW）。來源：台電「如何評估冷氣能力要多少」
  // https://www.taipower.com.tw/1136/1149/2273/3157/normalPost （2026-12-19 查）
  const KW_PER_PING = 0.52;      // 一般房間：每坪 450 kcal/h ÷ 860
  const KW_PER_PING_HOT = 0.58;  // 頂樓或西曬：每坪 500 kcal/h ÷ 860

  // 能源效率標示上的「年耗電量」相當於用這麼多小時來算。
  // 這個數字是從能源署登錄頁面上三款機型的官方年耗電量反推的（三款都吻合，誤差 1 度內），
  // 不是直接從法規條文抄來的。
  const LABEL_HOURS = 1188.4;

  // 依坪數估算需要的冷氣能力（kW）
  function neededKw(ping, hot) {
    return ping * (hot ? KW_PER_PING_HOT : KW_PER_PING);
  }

  // 能源效率標示上的年耗電量（度）＝ 冷氣能力 ÷ CSPF × 基準時數
  function labelKwh(capKw, cspf) {
    return (capKw / cspf) * LABEL_HOURS;
  }

  // 依使用者填的時數估算每年耗電量（度）＝ 冷氣能力 ÷ CSPF × 每天時數 × 30 天 × 月數
  // 和標示年耗電量是同一種算法，只是把基準時數換成使用者自己的時數。
  function yearlyKwh(capKw, cspf, hoursPerDay, months) {
    return (capKw / cspf) * hoursPerDay * 30 * months;
  }

  // 每年電費。台電夏月是 6～9 月共 4 個月，所以開冷氣的月份裡最多 4 個月用夏月單價，其餘用非夏月單價。
  // 單價是使用者選的那一個級距的單價，整年都用同一級距來估，不是實際帳單的累進算法。
  const SUMMER_MONTHS = 4;
  function seasonCost(kwh, months, summerPrice, otherPrice) {
    const summer = Math.min(months, SUMMER_MONTHS);
    return (kwh / months) * (summer * summerPrice + (months - summer) * otherPrice);
  }

  // 資料日期（YYYY-MM-DD，台灣時間）到現在過了幾天
  function daysSince(dateStr, now) {
    return Math.floor((now - new Date(dateStr + 'T00:00:00+08:00')) / 86400000);
  }

  // 住宅用電累進費率六個級距的每度單價（元）。來源：台電「請問電費如何計算？」
  // https://www.taipower.com.tw/2289/2558/2705/22997/normalPost （頁面更新日期 2026-05-05，2026-12-19 再核對）
  const PRICE_TIERS = [
    { label: '120 度以下', summer: 1.78, other: 1.78 },
    { label: '121～330 度', summer: 2.55, other: 2.26 },
    { label: '331～500 度', summer: 3.80, other: 3.13 },
    { label: '501～700 度', summer: 5.14, other: 4.24 },
    { label: '701～1000 度', summer: 6.44, other: 5.27 },
    { label: '1001 度以上', summer: 8.86, other: 7.03 },
  ];

  // 列出的機型：冷氣能力在「需要值」到「需要值的 1.35 倍」之間。
  // 用整數瓦特比較，避免 7.5 × 0.52 算成 3.9000000000000004 而漏掉剛好 3.9 kW 的機型。
  const FIT_MAX = 1.35;
  const watts = (kw) => Math.round(kw * 1000);
  function fitLabel(capKw, needKw) {
    if (watts(capKw) < watts(needKw)) return 'small';
    if (watts(capKw) > watts(needKw * FIT_MAX)) return 'big';
    return 'ok';
  }
  function fitsRoom(capKw, needKw) {
    return fitLabel(capKw, needKw) === 'ok';
  }
  // 顯示給人看的範圍，例如「3.9～5.265 kW」。直接寫篩選實際用的上下限（不四捨五入），寫出來的範圍才會和列出的機型一致。
  const kwText = (w) => (w % 100 === 0 ? (w / 1000).toFixed(1) : w % 10 === 0 ? (w / 1000).toFixed(2) : (w / 1000).toFixed(3));
  function fitRangeText(needKw) {
    return `${kwText(watts(needKw))}～${kwText(watts(needKw * FIT_MAX))} kW`;
  }

  // 使用者填的條件合不合理（頁面輸入、記住的條件、分享連結都用同一套範圍）
  const MAX_PING = 200;
  const validPing = (n) => n > 0 && n <= MAX_PING;
  const validHours = (n) => n > 0 && n <= 24;
  const validMonths = (n) => n > 0 && n <= 12;

  // 型號比對用：轉大寫，只留英文字母、數字和中文字
  function normModel(text) {
    return text.toUpperCase().replace(/[^0-9A-Z\u4e00-\u9fff]/g, '');
  }

  // 資料列的格式：[公司, 型號, CSPF, 等級, 冷氣能力kW, 耗電功率kW, 機型種類編號, 核准日期]
  // 排序方式：cspf＝省電分數高到低；cost＝每年電費低到高（等於 冷氣能力÷CSPF 小到大）；date＝核准日期新到舊
  const SORTS = ['cspf', 'cost', 'date'];
  function sortRows(rows, mode) {
    const by = {
      cspf: (a, b) => b[2] - a[2],
      cost: (a, b) => a[4] / a[2] - b[4] / b[2],
      date: (a, b) => (a[7] < b[7] ? 1 : a[7] > b[7] ? -1 : 0),
    }[mode];
    return rows.slice().sort(by);
  }

  function median(nums) {
    const a = nums.slice().sort((x, y) => x - y);
    const mid = a.length >> 1;
    return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
  }

  // 符合坪數、指定種類的機型裡，各能效等級有幾款、CSPF 和額定耗電功率的中位數
  function gradeStats(rows, needKw, typeIdx) {
    const out = {};
    for (let g = 1; g <= 5; g++) {
      const list = rows.filter((r) => r[3] === g && r[6] === typeIdx && fitsRoom(r[4], needKw));
      out[g] = list.length
        ? { n: list.length, cspf: median(list.map((r) => r[2])), power: median(list.map((r) => r[5])) }
        : { n: 0, cspf: null, power: null };
    }
    return out;
  }

  // 貴的那台幾年回本。每年省不到錢（0 或負數）就沒有回本年數。
  function paybackYears(priceDiff, yearlySaving) {
    return yearlySaving > 0 ? priceDiff / yearlySaving : null;
  }

  // 每個品牌 CSPF 最高的一款。ties＝同樣是最高分的有幾款，count＝這個品牌共幾款。依最高分由高到低排。
  function bestByBrand(rows, brandOf) {
    const map = new Map();
    for (const r of rows) {
      const brand = brandOf(r[0]);
      const cur = map.get(brand);
      if (!cur) map.set(brand, { brand, best: r, ties: 1, count: 1 });
      else {
        cur.count++;
        if (r[2] > cur.best[2]) { cur.best = r; cur.ties = 1; }
        else if (r[2] === cur.best[2]) cur.ties++;
      }
    }
    return [...map.values()].sort((a, b) => b.best[2] - a.best[2]);
  }

  // ---- 分享連結與記住條件 ----
  // 條件寫成一串文字（放在網址 # 後面，或存在瀏覽器裡）。picks 是勾選比較的機型代號。
  const MAX_PICKS = 3;
  function encodeState(state, picks) {
    const p = new URLSearchParams();
    p.set('ping', state.ping);
    if (state.hot) p.set('hot', '1');
    p.set('h', state.hours);
    p.set('m', state.months);
    p.set('p', state.price);
    p.set('type', state.type);
    p.set('brand', state.brand);
    if (state.g1only) p.set('g1', '1');
    p.set('sort', state.sort);
    (picks || []).forEach((t) => p.append('c', t));
    return p.toString();
  }

  // 讀回條件。連結可能是別人亂改的或很久以前的，所以每一項都檢查，不合理的就不放進結果（由頁面用預設值）。
  // known = { types: 目前資料裡的機型種類名稱, brands: 目前資料裡的品牌名稱 }
  // found：這串文字裡有沒有任何一項本站認得的條件（用來分辨網址 # 後面是不是分享連結）
  const STATE_KEYS = ['ping', 'hot', 'h', 'm', 'p', 'type', 'brand', 'g1', 'sort', 'c'];
  function decodeState(text, known) {
    const p = new URLSearchParams(text.replace(/^#/, ''));
    const found = STATE_KEYS.some((k) => p.has(k));
    const state = { hot: p.get('hot') === '1', g1only: p.get('g1') === '1' };
    const num = (key) => (p.get(key) === null || p.get(key) === '' ? NaN : Number(p.get(key)));
    if (validPing(num('ping'))) state.ping = num('ping');
    if (validHours(num('h'))) state.hours = num('h');
    if (validMonths(num('m'))) state.months = num('m');
    if (Number.isInteger(num('p')) && num('p') >= 0 && num('p') < PRICE_TIERS.length) state.price = num('p');
    if (p.get('type') === 'all' || known.types.includes(p.get('type'))) state.type = p.get('type');
    if (p.get('brand') === 'all' || known.brands.includes(p.get('brand'))) state.brand = p.get('brand');
    if (SORTS.includes(p.get('sort'))) state.sort = p.get('sort');
    const picks = [...new Set(p.getAll('c').filter((t) => t !== ''))].slice(0, MAX_PICKS);
    return { state, picks, found };
  }

  // 機型代號：通常就是型號；同一個型號有不只一家公司登錄時，後面加「@公司全名」。
  function pickToken(row, rows) {
    const same = rows.filter((r) => r[1] === row[1]).length;
    return same === 1 ? row[1] : row[1] + '@' + row[0];
  }

  // 用代號找回機型；資料更新後找不到、或分不出是哪一家，回傳 null。
  function findPick(rows, token) {
    const at = token.indexOf('@');
    const model = at < 0 ? token : token.slice(0, at);
    const company = at < 0 ? null : token.slice(at + 1);
    const hits = rows.filter((r) => r[1] === model && (company === null || r[0] === company));
    return hits.length === 1 ? hits[0] : null;
  }

  // 把一串代號找回機型。同一款被寫成兩種代號只算一次；找不到的型號放在 gone。
  function resolvePicks(rows, tokens) {
    const out = { rows: [], gone: [] };
    for (const token of tokens) {
      const row = findPick(rows, token);
      if (!row) out.gone.push(token.split('@')[0]);
      else if (!out.rows.includes(row) && out.rows.length < MAX_PICKS) out.rows.push(row);
    }
    return out;
  }

  const api = {
    LABEL_HOURS, PRICE_TIERS, FIT_MAX, SORTS, MAX_PICKS, MAX_PING,
    neededKw, labelKwh, yearlyKwh, seasonCost, daysSince,
    fitLabel, fitsRoom, fitRangeText, validPing, validHours, validMonths, normModel, sortRows, median, gradeStats, paybackYears, bestByBrand,
    encodeState, decodeState, pickToken, findPick, resolvePicks,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
