// 本機預覽用的小伺服器，只在自己電腦上看得到。用法：node serve.js，然後開 http://127.0.0.1:4173
const http = require('http');
const fs = require('fs');
const path = require('path');

const FILES = { '/': 'index.html', '/index.html': 'index.html', '/data.js': 'data.js', '/calc.js': 'calc.js' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

http.createServer((req, res) => {
  const name = FILES[req.url.split('?')[0]];
  if (!name) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('找不到這個頁面'); return; }
  fs.readFile(path.join(__dirname, name), (err, buf) => {
    if (err) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('讀檔失敗：' + err.message); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] });
    res.end(buf);
  });
}).listen(4173, '127.0.0.1', () => console.log('預覽網址：http://127.0.0.1:4173'));
