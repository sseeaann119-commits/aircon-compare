// 本機預覽用的小伺服器，只在自己電腦上看得到。用法：node serve.js，然後開 http://127.0.0.1:4173（要換埠號就設定環境變數 PORT）
// 只提供放在這個資料夾最上層、會公開上線的那幾種檔案（網頁、程式、樣式、圖片、網站地圖）。
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.xml': 'application/xml; charset=utf-8',
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const name = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  if (name.includes('/') || name.includes('\\') || !TYPES[path.extname(name)]) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('找不到這個頁面'); return;
  }
  fs.readFile(path.join(__dirname, name), (err, buf) => {
    if (err && err.code === 'ENOENT') { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('找不到這個頁面'); return; }
    if (err) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('讀檔失敗：' + err.message); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)], 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(PORT, '127.0.0.1', () => console.log('預覽網址：http://127.0.0.1:' + PORT));
