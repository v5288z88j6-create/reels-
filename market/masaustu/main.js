// Marketim masaüstü programı — ana süreç.
// Veri, Google Drive klasöründe tutulur. Her bilgisayar yalnız KENDİ dosyasını yazar (veri-<bilgisayar>.json),
// diğer bilgisayarların dosyalarını okuyup birleştirir. Böylece Drive'da yazma çakışması olmaz.
const { app, BrowserWindow, ipcMain, dialog, Menu, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');

let win = null;
let cfg = {};
let cfgPath = '';
let lastWritten = '';
let lastSig = null;

function loadCfg() {
  cfgPath = path.join(app.getPath('userData'), 'ayarlar.json');
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch (e) { cfg = {}; }
  if (process.env.MARKETIM_DIR) cfg.klasor = process.env.MARKETIM_DIR; // test için
}
function saveCfg() {
  try { fs.mkdirSync(path.dirname(cfgPath), { recursive: true }); fs.writeFileSync(cfgPath, JSON.stringify(cfg)); } catch (e) {}
}
function machineId() {
  if (!cfg.makine) {
    cfg.makine = (os.hostname().replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'PC') + '-' + Math.random().toString(36).slice(2, 6);
    saveCfg();
  }
  return cfg.makine;
}
const ownFile = () => path.join(cfg.klasor, 'veri-' + machineId() + '.json');
const isData = (f) => /^veri-[A-Za-z0-9_-]+\.json$/.test(f);

function atomicWrite(file, text) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.tmp');
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function driveCandidates() {
  const out = [];
  const names = ['My Drive', "Drive'ım", 'Drive’ım', 'Google Drive', path.join('Google Drive', 'My Drive')];
  const bases = [os.homedir()];
  if (process.platform === 'win32') for (let c = 68; c <= 90; c++) bases.push(String.fromCharCode(c) + ':\\');
  for (const b of bases) for (const n of names) {
    const p = path.join(b, n);
    try { if (fs.statSync(p).isDirectory()) out.push(path.join(p, 'Marketim')); } catch (e) {}
  }
  return [...new Set(out)];
}

function readAll() {
  const out = [];
  if (!cfg.klasor) return out;
  let files = [];
  try { files = fs.readdirSync(cfg.klasor); } catch (e) { return out; }
  for (const f of files) {
    if (!isData(f)) continue;
    try { out.push({ dosya: f, data: JSON.parse(fs.readFileSync(path.join(cfg.klasor, f), 'utf8')) }); }
    catch (e) { /* Drive henüz yarım indirmiş olabilir; sonraki turda tekrar denenir */ }
  }
  return out;
}

function signature() {
  if (!cfg.klasor) return '';
  const own = 'veri-' + machineId() + '.json';
  let s = '';
  try {
    for (const f of fs.readdirSync(cfg.klasor).sort()) {
      if (!isData(f) || f === own) continue;
      const st = fs.statSync(path.join(cfg.klasor, f));
      s += f + ':' + st.mtimeMs + ':' + st.size + ';';
    }
  } catch (e) {}
  return s;
}

function startWatch() {
  lastSig = signature();
  if (startWatch.t) return;
  startWatch.t = setInterval(() => {
    const s = signature();
    if (lastSig !== null && s !== lastSig) {
      lastSig = s;
      if (win && !win.isDestroyed()) win.webContents.send('changed');
    }
  }, 4000);
}

function writeOwn(json) {
  if (!cfg.klasor || json === lastWritten) return true;
  fs.mkdirSync(cfg.klasor, { recursive: true });
  atomicWrite(ownFile(), json);
  lastWritten = json;
  return true;
}

ipcMain.handle('info', () => ({ klasor: cfg.klasor || null, makine: machineId() }));
ipcMain.handle('suggest', () => driveCandidates());
ipcMain.handle('pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('setFolder', (e, p) => {
  const dir = p || path.join(app.getPath('userData'), 'veri'); // null → yalnız bu bilgisayar
  fs.mkdirSync(dir, { recursive: true });
  cfg.klasor = dir; lastWritten = '';
  saveCfg(); startWatch();
  return dir;
});
ipcMain.handle('loadAll', () => readAll());
ipcMain.handle('save', (e, json) => writeOwn(json));
ipcMain.on('saveSync', (e, json) => { try { writeOwn(json); e.returnValue = true; } catch (err) { e.returnValue = false; } });
ipcMain.handle('backup', (e, json) => {
  const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const dir = path.join(cfg.klasor, 'yedek');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `yedek-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}-${p2(d.getMinutes())}-${machineId()}.json`);
  atomicWrite(f, json);
  return f;
});
ipcMain.handle('printers', async () => { try { return (await win.webContents.getPrintersAsync()).map((x) => ({ ad: x.name, varsayilan: !!x.isDefault })); } catch (e) { return []; } });
// Hatırlatma: Windows bildirimi + pencereyi öne getir
ipcMain.on('attn', (e, title, body) => {
  try { if (Notification.isSupported()) new Notification({ title, body }).show(); } catch (err) {}
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.flashFrame(true); setTimeout(() => { try { win.flashFrame(false); } catch (x) {} }, 6000); }
});
// Windows'ta alert/confirm sonrası yazı kutularının odağı kaybolma hatası için
ipcMain.on('refocus', () => { if (win && !win.isDestroyed()) { win.blur(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600,
    title: 'Marketim', autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 900, height: 700 } }));
  win.loadFile(path.join(__dirname, 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    loadCfg();
    if (cfg.klasor) startWatch();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
