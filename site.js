// 五個頁面共用的部分：資料檢查、品牌對照、記住條件、頁尾的資料日期、流量統計同意視窗。
// 要先載入 data.js 和 calc.js。資料沒載入成功時 Site.ok 是 false，各頁面看到就不再往下算。
window.Site = (function () {
  const GA_ID = 'G-PLNC1TSL7Z'; // Google Analytics 的評估 ID；留空白就完全不載入流量統計
  const STATE_KEY = 'aircon-compare:state';      // 記住上次填的條件
  const CONSENT_KEY = 'aircon-compare:gaConsent'; // 記住要不要流量統計
  const STALE_DAYS = 45; // 資料超過這麼多天沒有確認過，就在頁面上提醒（正常情況每週會自動確認一次）
  const SPLIT_NAME = '一對一分離式';

  const $ = (id) => document.getElementById(id);
  const D = window.AIRCON_DATA;
  const ok = Boolean(D && Array.isArray(D.rows) && D.rows.length > 0);

  function showError(text) {
    $('error').style.display = 'block';
    $('error').textContent = text;
  }

  // 公司全名 → 常見品牌名稱（這份對照是本站自己整理的，政府資料只有公司全名）
  const BRAND = {
    '東元電機股份有限公司': '東元 TECO', '禾聯碩股份有限公司': '禾聯 HERAN', '台灣松下電器股份有限公司': '國際牌 Panasonic',
    '萬士益冷氣股份有限公司': '萬士益 MAXE', '台灣博世舒適科技股份有限公司': '日立 HITACHI', '聲寶股份有限公司': '聲寶 SAMPO',
    '臺灣格力股份有限公司': '格力 GREE', '台灣夏普股份有限公司': '夏普 SHARP', '和泰興業股份有限公司': '大金 DAIKIN',
    '台灣三洋電機股份有限公司': '台灣三洋 SANLUX', '大同股份有限公司': '大同 TATUNG', '大同綜合訊電股份有限公司': '大同 TATUNG',
    '台灣三菱電機股份有限公司': '三菱電機', '台灣樂金電器股份有限公司': 'LG', '台灣開利股份有限公司': '開利 Carrier',
    '冰點空調冷氣股份有限公司': '冰點', '華菱開發股份有限公司': '華菱 HAWRIN', '上洋產業股份有限公司': '三菱重工'
  };
  const brandOf = (company) => BRAND[company] || company.replace(/股份有限公司|有限公司/g, '');

  const fmt = (n) => Math.round(n).toLocaleString('zh-TW');
  const link = (href, text) => Object.assign(document.createElement('a'), { href, textContent: text });

  // 手機版把每一列排成卡片時，label 會顯示在數值前面
  function cell(tr, label, text, cls) {
    const td = document.createElement('td');
    td.textContent = text;
    td.dataset.label = label;
    if (cls) td.className = cls;
    tr.appendChild(td);
    return td;
  }

  // 品牌清單（依機型數量由多到少）
  const brands = [];
  if (ok) {
    const count = {};
    D.rows.forEach((r) => { const b = brandOf(r[0]); count[b] = (count[b] || 0) + 1; });
    brands.push(...Object.keys(count).sort((a, b) => count[b] - count[a]));
  }
  const splitIdx = ok ? D.types.indexOf(SPLIT_NAME) : -1;

  const DEFAULTS = {
    ping: 5, hot: false, hours: 8, months: 5, price: 2,
    type: splitIdx >= 0 ? SPLIT_NAME : 'all', brand: 'all', g1only: false, sort: 'cspf'
  };

  // 有些瀏覽器設定會擋掉儲存功能，這時一碰 localStorage 就出錯。擋掉時不記條件、不顯示統計同意視窗，並在隱私說明講明。
  let storage = null;
  try {
    storage = window.localStorage;
    storage.getItem(STATE_KEY);
  } catch (e) {
    storage = null;
  }

  let saveFailed = false;

  const known = () => ({ types: D.types, brands });

  // 讀回上次的條件（沒有就用預設值）。回傳 { state, picks }
  function load() {
    const saved = storage && storage.getItem(STATE_KEY);
    const got = saved ? Calc.decodeState(saved, known()) : { state: {}, picks: [] };
    return { state: Object.assign({}, DEFAULTS, got.state), picks: got.picks };
  }
  // 有些瀏覽器讀得到但寫不進去（空間滿了、無痕模式）。寫入失敗就改成不記條件，並在隱私說明補一句，試算照常進行。
  function save(state, picks) {
    if (!storage || saveFailed) return;
    try {
      storage.setItem(STATE_KEY, Calc.encodeState(state, picks));
    } catch (e) {
      saveFailed = true; // 之後不再嘗試寫入條件；讀取和清除照常，「恢復預設」「清除記住的條件」才清得掉舊資料
      $('privacy').append(' 你的瀏覽器目前存不進資料（' + e.name + '），所以本站不會記住你填的條件。');
    }
  }
  // 小工具頁只改其中幾項（例如坪數），其他項目和勾選的機型保留
  function remember(part) {
    const cur = load();
    save(Object.assign(cur.state, part), cur.picks);
  }
  function forget() {
    if (storage) storage.removeItem(STATE_KEY);
  }

  // 電價級距下拉選單
  function fillPrice(select, value) {
    Calc.PRICE_TIERS.forEach((t, i) => select.add(new Option(`${t.label}（夏月每度 ${t.summer.toFixed(2)} 元）`, String(i))));
    select.value = String(value);
  }

  // 把共用的條件欄位（頁面上有哪個就填哪個）設成記住的值
  function fillInputs(state) {
    if ($('ping')) $('ping').value = state.ping;
    if ($('hot')) $('hot').checked = state.hot;
    if ($('hours')) $('hours').value = state.hours;
    if ($('months')) $('months').value = state.months;
    if ($('price')) fillPrice($('price'), state.price);
  }

  // 帶著坪數回首頁看機型的連結
  function homeLink(part) {
    return './#' + Calc.encodeState(Object.assign(load().state, part), []);
  }

  function loadGa() {
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    // 分享連結把坪數等條件放在網址 # 後面；統計只送不含 # 的網址，條件不會傳給 Google
    window.gtag('config', GA_ID, { page_location: location.origin + location.pathname });
  }

  // 頁尾的資料日期和款數、資料太舊的提醒、隱私說明裡的按鈕、流量統計同意視窗
  function initCommon() {
    $('dataYear').textContent = D.fetchedDate.slice(0, 4);
    $('dataDate').textContent = `（本站 ${D.fetchedDate} 向能源署確認的版本）`;
    $('dataCount').textContent = `本站共收錄 ${D.rows.length.toLocaleString('zh-TW')} 款機型。`;
    const age = Calc.daysSince(D.fetchedDate, new Date());
    if (age > STALE_DAYS) {
      $('stale').style.display = '';
      $('stale').textContent = `本站的資料已經 ${age} 天沒有更新，可能不是最新的，新上市的機型可能沒有列出。`;
    }

    const privacy = $('privacy');
    if (!storage) {
      privacy.append(' 你的瀏覽器擋掉了網站的儲存功能，所以本站不會記住你填的條件，也不會載入流量統計。');
      return;
    }
    const clear = Object.assign(document.createElement('button'), { type: 'button', textContent: '清除記住的條件' });
    clear.addEventListener('click', () => { forget(); location.reload(); });
    privacy.append(' ', clear);
    if (!GA_ID) return;

    const choice = storage.getItem(CONSENT_KEY);
    if (choice === 'yes') loadGa();
    if (choice === 'yes' || choice === 'no') {
      const reset = Object.assign(document.createElement('button'), { type: 'button', textContent: '重新選擇要不要統計' });
      reset.addEventListener('click', () => { storage.removeItem(CONSENT_KEY); location.reload(); });
      privacy.append(' ', reset);
    } else {
      $('consent').style.display = 'block';
      // 選擇存不進去也沒關係：這次照選的做，下次開頁會再問一次
      const keep = (value) => { try { storage.setItem(CONSENT_KEY, value); } catch (e) { /* 存不進去，下次再問 */ } };
      $('consentYes').addEventListener('click', () => { $('consent').style.display = 'none'; keep('yes'); loadGa(); });
      $('consentNo').addEventListener('click', () => { $('consent').style.display = 'none'; keep('no'); });
    }
  }

  if (!ok) showError('資料檔沒有載入成功（data.js 不存在或是空的），目前無法試算。請稍後重新整理再試。');

  return {
    $, D, ok, brands, splitIdx, SPLIT_NAME, DEFAULTS,
    brandOf, fmt, link, cell, showError, known, load, save, remember, forget, fillPrice, fillInputs, homeLink, initCommon
  };
})();
