# 冷氣省電比一比

依坪數找適合的冷氣機型，試算每年大約多少電費的小工具網頁。

- 資料來源：經濟部能源署「無風管空氣調節機能源效率分級標示登錄資訊」，依[政府資料開放授權條款－第1版](https://data.gov.tw/license)利用。
- 本站不是政府機關，也不代表任何廠商。試算結果是估計值，購買前請以產品上的能源效率標示為準。
- 資料每週自動更新一次（`.github/workflows/update.yml`）。
- 發現資料或品牌名稱有錯，歡迎開 Issue 回報。

## 檔案

- `index.html`：首頁（機型比較、型號搜尋、分享連結）
- `size.html`、`hourly-cost.html`、`grade-savings.html`、`brands.html`：四個主題小工具頁
- `calc.js`：試算公式（網頁和測試共用）
- `site.js`、`site.css`：五個頁面共用的程式和樣式
- `sitemap.xml`、`og.png`、`favicon.svg`：網站地圖、分享預覽圖、網站圖示
- `build_data.js`、`update_data.js`：整理和更新資料
- `test.js`：自動測試（`node --test test.js`）
