#!/usr/bin/env node
// Local drag-and-drop UI: double-click PickEm.command / pickem.cmd, or run
//   node ui.js [--no-open]
// then drop your saved Steam personal-data HTML into the page.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { prepare, buildViewer, openUrl } = require('./lib/pipeline');

const root = process.cwd();
const noOpen = process.argv.includes('--no-open');
const check = process.argv.includes('--check');
if (check) {
  // smoke test for packaged builds: verifies the bundled data is readable
  const path = require('path');
  const { renderViewer } = require('./build_viewer');
  const { majors } = require('./majors');
  const missing = majors.filter((m) => !fs.existsSync(path.join(__dirname, m.results)));
  const html = renderViewer({ events: [], leaderboard: [], souvenirs: [] });
  if (missing.length) {
    console.error(`self-check failed, missing data: ${missing.map((m) => m.id).join(', ')}`);
    process.exit(1);
  }
  console.log(`pickem-viewer self-check ok (${majors.length} Majors bundled, ${html.length} bytes rendered)`);
  process.exit(0);
}

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pick'Em viewer</title>
<style>
  :root { color-scheme: dark; }
  body { font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: #0b0f16; color: #dbe4ef; margin: 0; min-height: 100vh;
    display: flex; align-items: center; justify-content: center; }
  main { width: min(560px, 90vw); padding: 40px 0; }
  h1 { font-size: 26px; margin: 0 0 6px; letter-spacing: -.02em; }
  h1 span { color: #58a6ff; }
  p.sub { color: #7c8a9c; margin: 0 0 24px; }
  #drop { border: 2px dashed #2c3a50; border-radius: 16px; padding: 46px 24px; text-align: center;
    transition: border-color .2s, background .2s, transform .2s; cursor: pointer; }
  #drop.over { border-color: #58a6ff; background: rgba(88,166,255,.08); transform: scale(1.01); }
  #drop .big { font-size: 34px; margin-bottom: 8px; }
  #drop small { color: #7c8a9c; }
  input[type=file] { display: none; }
  #status { margin-top: 20px; white-space: pre-wrap; font: 13px ui-monospace, Menlo, monospace; color: #aab6c6; }
  #status.error { color: #f85149; }
  #view { display: none; margin-top: 18px; background: #238636; color: #fff; border: 0; border-radius: 10px;
    padding: 10px 22px; font: inherit; font-weight: 600; cursor: pointer; }
  #view:hover { background: #2ea043; }
  .spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid #2c3a50; border-top-color: #58a6ff;
    border-radius: 50%; animation: spin .8s linear infinite; vertical-align: -2px; margin-right: 8px; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
<main>
  <h1>CS2 Major <span>Pick'Em</span> viewer</h1>
  <p class="sub">Drop your saved Steam personal-data page here - no terminal needed.</p>
  <div id="drop" tabindex="0">
    <div class="big">⬇</div>
    <div><b>Drop the HTML file</b> or click to choose it</div>
    <small>steamcommunity.com/my/gcpd/730/?tab=majors &rarr; Ctrl/Cmd+S &rarr; HTML</small>
    <input type="file" id="file" accept=".html,.htm,text/html">
  </div>
  <div id="status"></div>
  <button id="view" type="button">Open my Pick'Em history</button>
</main>
<script>
  const drop = document.getElementById('drop');
  const fileInput = document.getElementById('file');
  const status = document.getElementById('status');
  const view = document.getElementById('view');
  let busy = false;

  drop.addEventListener('click', () => fileInput.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.click(); });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) handle(fileInput.files[0]); });
  for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const type of ['dragleave', 'drop']) drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) handle(f); });
  view.addEventListener('click', () => { window.location.href = '/viewer'; });

  async function handle(file) {
    if (busy) return;
    busy = true;
    view.style.display = 'none';
    status.className = '';
    status.innerHTML = '<span class="spinner"></span>Reading ' + file.name.replace(/[<>&]/g, '') + ' ...';
    try {
      const text = await file.text();
      status.innerHTML = '<span class="spinner"></span>Parsing your picks and looking up results ...';
      const res = await fetch('/upload', { method: 'POST', body: text });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'build failed');
      status.className = '';
      status.textContent = (data.log || []).join('\\n');
      view.style.display = 'inline-block';
    } catch (err) {
      status.className = 'error';
      status.textContent = err.message;
    } finally {
      busy = false;
    }
  }
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(page);
  }
  if (req.method === 'POST' && req.url === '/upload') {
    const logLines = [];
    const log = (m) => logLines.push(m);
    let body = '';
    let size = 0;
    try {
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 25 * 1024 * 1024) {
          res.writeHead(413, { 'content-type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: 'File too large (25 MB limit)' }));
        }
        body += chunk;
      }
      await prepare(body, { log });
      const ok = buildViewer(log);
      res.writeHead(ok ? 200 : 500, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok, log: logLines }));
    } catch (e) {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: e.message || String(e), log: logLines }));
    }
  }
  if (req.method === 'GET' && req.url === '/viewer') {
    const file = path.join(root, 'viewer.html');
    if (!fs.existsSync(file)) {
      res.writeHead(404);
      return res.end('No viewer built yet.');
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(file));
  }
  res.writeHead(404);
  res.end('not found');
});

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/`;
  console.log(`Pick'Em viewer UI: ${url}`);
  console.log('Leave this window open while using it. Ctrl+C to stop.');
  if (!noOpen) openUrl(url);
});
