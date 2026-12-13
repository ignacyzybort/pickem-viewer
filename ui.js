#!/usr/bin/env node
// Local drag-and-drop UI: double-click PickEm.app / PickEm.command / pickem.cmd,
// or run `node ui.js [--no-open]`, then drop your saved Steam
// personal-data HTML into the page.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { prepare, buildViewer, openUrl } = require('./lib/pipeline');

const root = process.cwd();
const noOpen = process.argv.includes('--no-open');
const check = process.argv.includes('--check');
if (check) {
  // smoke test for packaged builds: verifies the bundled data is readable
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

// Same design system as the generated viewer (build_viewer.js): palette,
// typography, chips and card treatment.
const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pick'Em archive · import</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #07090d; --panel: #0d1017; --panel2: #11151d; --border: #1c222c; --border2: #2a3341;
    --text: #e7ecf3; --dim: #8b95a6; --faint: #5a6474; --good: #34d399;
    --accent: #38bdf8; --accent2: #a78bfa;
    --shadow: 0 20px 50px -30px rgba(0, 0, 0, .8);
  }
  body.light {
    color-scheme: light;
    --bg: #f4f6fa; --panel: #ffffff; --panel2: #f4f6fa; --border: #e2e7ef; --border2: #cfd6e2;
    --text: #10151d; --dim: #5c6779; --faint: #8a94a5; --good: #047857;
    --shadow: 0 20px 50px -35px rgba(15, 25, 40, .35);
  }
  * { box-sizing: border-box; }
  body {
    font: 15px/1.55 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    background: var(--bg); color: var(--text); margin: 0; min-height: 100vh;
    display: flex; align-items: center; justify-content: center; padding: 24px;
    transition: background .3s, color .3s; -webkit-font-smoothing: antialiased;
  }
  body::before {
    content: ''; position: fixed; inset: 0; z-index: -1; pointer-events: none;
    background:
      radial-gradient(900px 500px at 15% -5%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 65%),
      radial-gradient(800px 500px at 90% 10%, color-mix(in srgb, var(--accent2) 7%, transparent), transparent 65%);
  }
  main { width: min(580px, 94vw); padding: 36px 0; animation: rise .55s cubic-bezier(.2, .8, .2, 1) both; }
  @keyframes rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
  .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .eyebrow { font-size: 11px; text-transform: uppercase; letter-spacing: .18em; color: var(--faint); margin: 0 0 10px; }
  h1 { font-size: clamp(26px, 5vw, 36px); line-height: 1.05; margin: 0 0 10px; letter-spacing: -.02em; font-weight: 750; }
  h1 em {
    font-style: normal;
    background: linear-gradient(90deg, var(--accent), var(--accent2));
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .sub { color: var(--dim); margin: 0 0 22px; max-width: 46ch; }
  .theme-btn {
    flex: none; font: inherit; font-size: 13px; color: var(--text); background: var(--panel);
    border: 1px solid var(--border); border-radius: 9px; padding: 5px 13px; cursor: pointer;
    transition: border-color .15s, transform .15s;
  }
  .theme-btn:hover { border-color: var(--accent); transform: translateY(-1px); }
  #drop {
    display: block; width: 100%; text-align: center; cursor: pointer;
    background: var(--panel); border: 1.5px dashed var(--border2); border-radius: 16px;
    padding: 44px 24px; transition: border-color .2s, background .2s, transform .2s, box-shadow .2s;
    box-shadow: var(--shadow);
  }
  #drop:hover, #drop:focus-visible { border-color: var(--accent); outline: none; }
  #drop.over {
    border-color: var(--accent); background: color-mix(in srgb, var(--accent) 7%, var(--panel));
    transform: scale(1.01); box-shadow: 0 0 60px -20px var(--accent);
  }
  #drop .glyph {
    width: 54px; height: 54px; margin: 0 auto 14px; border-radius: 14px;
    display: grid; place-items: center; font-size: 22px;
    color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
    box-shadow: 0 0 30px -10px var(--accent);
  }
  #drop b { display: block; font-size: 16px; margin-bottom: 4px; }
  #drop small { color: var(--dim); display: block; line-height: 1.6; }
  #drop .file { color: var(--accent); font-weight: 600; }
  input[type=file] { display: none; }
  #status { margin-top: 20px; display: none; }
  #status.show { display: block; animation: rise .3s ease both; }
  #status .line { display: flex; gap: 8px; align-items: baseline; font: 13px/1.7 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dim); }
  #status .line::before { content: '›'; color: var(--faint); }
  #status .err { color: #fb7185; font-weight: 600; }
  .spinner {
    display: inline-block; width: 12px; height: 12px; border: 2px solid var(--border2);
    border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite;
    vertical-align: -2px; margin-right: 8px;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  #view {
    display: none; margin-top: 20px; text-decoration: none; text-align: center;
    background: linear-gradient(135deg, var(--accent), var(--accent2)); color: #06121a;
    border-radius: 11px; padding: 11px 22px; font-weight: 700;
    transition: transform .15s, box-shadow .15s;
  }
  #view:hover { transform: translateY(-1px); box-shadow: 0 10px 30px -12px var(--accent); }
  .foot { margin-top: 22px; color: var(--faint); font-size: 12.5px; text-align: center; }
  .foot code {
    background: var(--panel2); border: 1px solid var(--border); border-radius: 6px;
    padding: 1px 6px; font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dim);
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
</style>
</head>
<body>
<main>
  <div class="top">
    <div>
      <p class="eyebrow">Counter-Strike Major archive</p>
      <h1>Pick'Em <em>viewer</em></h1>
    </div>
    <button class="theme-btn" id="theme" type="button" aria-label="toggle color theme">◐ theme</button>
  </div>
  <p class="sub">Drop your saved Steam personal-data page and get a full history of your Major picks - no terminal needed.</p>
  <div id="drop" tabindex="0" role="button" aria-label="choose or drop the saved HTML file">
    <div class="glyph">⬇</div>
    <b>Drop the HTML file here</b>
    <small>or click to choose it<br>
    steamcommunity.com/my/gcpd/730/?tab=majors → Ctrl/Cmd+S → HTML</small>
    <input type="file" id="file" accept=".html,.htm,text/html">
  </div>
  <div id="status" aria-live="polite"></div>
  <a id="view" href="/viewer">Open your Pick'Em history →</a>
  <p class="foot">Everything runs locally · your data never leaves this machine</p>
</main>
<script>
  const drop = document.getElementById('drop');
  const fileInput = document.getElementById('file');
  const status = document.getElementById('status');
  const view = document.getElementById('view');
  let busy = false;

  document.getElementById('theme').addEventListener('click', () => document.body.classList.toggle('light'));
  drop.addEventListener('click', () => fileInput.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.click(); });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) handle(fileInput.files[0]); });
  for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const type of ['dragleave', 'drop']) drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) handle(f); });

  function line(text, cls) {
    const div = document.createElement('div');
    div.className = 'line' + (cls ? ' ' + cls : '');
    div.textContent = text;
    status.appendChild(div);
    return div;
  }

  function waitLine(text) {
    const div = line('');
    const spinner = document.createElement('span');
    spinner.className = 'spinner';
    div.append(spinner, text);
    return div;
  }

  async function handle(file) {
    if (busy) return;
    busy = true;
    view.style.display = 'none';
    status.className = 'show';
    status.replaceChildren();
    let wait = waitLine('Reading ' + file.name + ' ...');
    try {
      const text = await file.text();
      wait.remove();
      wait = waitLine('Parsing picks and looking up results ...');
      const res = await fetch('/upload', { method: 'POST', body: text });
      const data = await res.json();
      wait.remove();
      for (const entry of data.log || []) line(entry);
      if (!data.ok) throw new Error(data.error || 'build failed');
      view.style.display = 'block';
    } catch (err) {
      wait.remove();
      line(err.message, 'err');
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
