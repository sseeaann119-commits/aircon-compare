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

  const api = { LABEL_HOURS, neededKw, labelKwh, yearlyKwh, seasonCost, daysSince };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
