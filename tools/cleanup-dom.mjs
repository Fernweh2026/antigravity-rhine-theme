import fs from 'node:fs';
import path from 'node:path';
try {
  const port = fs.readFileSync(path.join(process.env.APPDATA, 'Antigravity', 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0].trim();
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /^https?:\/\/127\.0\.0\.1/.test(t.url));
  if (!page) { console.log('无页面目标'); process.exit(0); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 1; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = id++; pending.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const expr = [
    "(() => { let n = 0;",
    "if (window.__rhinePanel && typeof window.__rhinePanel.dispose === 'function') { window.__rhinePanel.dispose(); n++; }",
    "document.querySelectorAll('[data-rhine-nav], [data-rhine-nav-wrap], #ag-rhine-host-settings-nav').forEach(el => { const w = el.closest?.('[data-rhine-nav-wrap]') || el.parentElement; if (w && w.parentElement && (w.getAttribute?.('data-rhine-nav-wrap') || el.getAttribute?.('data-rhine-nav'))) { w.remove(); n++; } else { el.remove(); n++; } });",
    "document.querySelectorAll('[data-rhine-mount-root], #ag-rhine-host-settings-page, #ag-rhine-host-settings-styles').forEach(el => { el.remove(); n++; });",
    "document.querySelectorAll('[data-rhine-host-open],[data-rhine-custom-active],[data-rhine-muted],[data-rhine-hidden],[data-rhine-split-row],[data-rhine-right-pane]').forEach(el => { ['data-rhine-host-open','data-rhine-custom-active','data-rhine-muted','data-rhine-hidden','data-rhine-split-row','data-rhine-right-pane'].forEach(a => el.removeAttribute(a)); });",
    "return n; })()"
  ].join('\n');
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log('已移除节点数: ' + (r.result && r.result.value));
  ws.close();
} catch (e) { console.log('CDP 不可用: ' + e.message); }
process.exit(0);
