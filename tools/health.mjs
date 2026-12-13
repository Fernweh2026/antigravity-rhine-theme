import fs from 'node:fs';
import path from 'node:path';
const port = fs.readFileSync(path.join(process.env.APPDATA, 'Antigravity', 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0].trim();
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && /^https?:\/\/127\.0\.0\.1/.test(t.url));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } };
const send = (method, params = {}) => new Promise((res, rej) => { const i = id++; pending.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const expr = [
  "JSON.stringify({",
  " title: document.title,",
  " url: location.href,",
  " rhineNav: document.querySelectorAll('[data-rhine-nav]').length,",
  " rhineHost: document.querySelectorAll('[data-rhine-mount-root]').length,",
  " settingsBtn: !!document.querySelector('[data-testid=\"settings-button\"]'),",
  " bodyChildren: document.body.children.length",
  "}, null, 2)"
].join('\n');
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(r.result.value || JSON.stringify(r.exceptionDetails));
ws.close(); process.exit(0);