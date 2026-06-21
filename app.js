// ============================================================
// Piper AI - app.js
// ============================================================

// ===== INDEXEDDB STORAGE LAYER =====
const IDB_NAME = 'acb_db';
const IDB_VERSION = 1;
const IDB_STORE = 'kv';
let _idbInstance = null;

function idbOpen() {
    return new Promise((resolve, reject) => {
        if (_idbInstance) { resolve(_idbInstance); return; }
        if (!window.indexedDB) { reject(new Error('IndexedDB not supported')); return; }
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) {
                db.createObjectStore(IDB_STORE);
            }
        };
        req.onsuccess = () => { _idbInstance = req.result; resolve(_idbInstance); };
        req.onerror = () => reject(req.error);
    });
}

// ===== CRYPTO UTILS =====
const CRYPTO_KEY_ID = 'acb_crypto_key';

async function getOrGenerateCryptoKey() {
    let keyData = localStorage.getItem(CRYPTO_KEY_ID);
    if (!keyData) {
        const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
        const exported = await crypto.subtle.exportKey('jwk', key);
        localStorage.setItem(CRYPTO_KEY_ID, JSON.stringify(exported));
        return key;
    } else {
        const jwk = JSON.parse(keyData);
        return await crypto.subtle.importKey('jwk', jwk, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    }
}

async function encryptData(data) {
    try {
        const key = await getOrGenerateCryptoKey();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encoded = new TextEncoder().encode(JSON.stringify(data));
        const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
        return { iv: Array.from(iv), data: Array.from(new Uint8Array(encrypted)), _encrypted: true };
    } catch (e) { console.error('Encrypt failed', e); return data; }
}

async function decryptData(encryptedObj) {
    if (!encryptedObj || !encryptedObj._encrypted) return encryptedObj;
    try {
        const key = await getOrGenerateCryptoKey();
        const iv = new Uint8Array(encryptedObj.iv);
        const data = new Uint8Array(encryptedObj.data);
        const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
        return JSON.parse(new TextDecoder().decode(decrypted));
    } catch (e) { console.error('Decrypt failed', e); return []; }
}

async function idbSet(key, value) {
    try {
        let finalValue = value;
        if (key === 'apiKeys' || key === 'netlify_token' || key === 'github_token') {
            finalValue = await encryptData(value);
        }
        const db = await idbOpen();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).put(finalValue, key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
    } catch (e) { console.error('idbSet failed:', e); return false; }
}

async function idbGet(key) {
    try {
        const db = await idbOpen();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(key);
            req.onsuccess = async () => {
                let res = req.result;
                if ((key === 'apiKeys' || key === 'netlify_token' || key === 'github_token') && res && res._encrypted) {
                    res = await decryptData(res) || (key === 'apiKeys' ? [] : null);
                }
                resolve(res);
            };
            req.onerror = () => reject(req.error);
        });
    } catch (e) { console.error('idbGet failed:', e); return undefined; }
}

async function idbGetAllKeys() {
    try {
        const db = await idbOpen();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).getAllKeys();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    } catch (e) { return []; }
}

// ===== TEMPLATES =====
const TEMPLATES = [
    {
        id: 'discord-py',
        name: 'Discord Bot',
        desc: 'Python / discord.py v2',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
        files: [
            { name: 'main.py', content: '# Discord Bot (Python)\n# AIに「コマンドbotを作って」などと指示してください\n' },
            { name: 'requirements.txt', content: 'discord.py>=2.3.0\npython-dotenv\n' },
            { name: '.env.example', content: 'DISCORD_TOKEN=your_token_here\n' },
        ]
    },
    {
        id: 'discord-js',
        name: 'Discord Bot',
        desc: 'Node.js / discord.js v14',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
        files: [
            { name: 'index.js', content: '// Discord Bot (Node.js)\n// AIに指示してください\n' },
            { name: 'package.json', content: '{\n  "name": "discord-bot",\n  "version": "1.0.0",\n  "main": "index.js",\n  "dependencies": {\n    "discord.js": "^14.0.0",\n    "dotenv": "^16.0.0"\n  }\n}\n' },
        ]
    },
    {
        id: 'webapp',
        name: 'Webアプリ',
        desc: 'HTML + CSS + JavaScript',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
        files: [
            { name: 'index.html', content: '<!DOCTYPE html>\n<html lang="ja">\n<head>\n    <meta charset="UTF-8">\n    <meta name="viewport" content="width=device-width, initial-scale=1.0">\n    <title>Webアプリ</title>\n    <link rel="stylesheet" href="style.css">\n</head>\n<body>\n\n    <script src="app.js"></script>\n</body>\n</html>\n' },
            { name: 'style.css', content: '/* スタイル */\n* { box-sizing: border-box; margin: 0; padding: 0; }\nbody { font-family: system-ui, sans-serif; }\n' },
            { name: 'app.js', content: '// メインスクリプト\n' },
        ]
    },
    {
        id: 'react',
        name: 'Reactアプリ',
        desc: 'Vite + React + TypeScript',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></svg>`,
        files: [
            { name: 'App.tsx', content: 'import { useState } from "react"\n\nfunction App() {\n  const [count, setCount] = useState(0)\n  return (\n    <div>\n      <h1>React App</h1>\n      <button onClick={() => setCount(c => c + 1)}>Count: {count}</button>\n    </div>\n  )\n}\n\nexport default App\n' },
            { name: 'main.tsx', content: 'import { StrictMode } from "react"\nimport { createRoot } from "react-dom/client"\nimport App from "./App"\n\ncreateRoot(document.getElementById("root")!).render(\n  <StrictMode><App /></StrictMode>\n)\n' },
            { name: 'package.json', content: '{\n  "name": "react-app",\n  "scripts": { "dev": "vite", "build": "vite build" },\n  "dependencies": { "react": "^18.0.0", "react-dom": "^18.0.0" },\n  "devDependencies": { "@vitejs/plugin-react": "^4.0.0", "typescript": "^5.0.0", "vite": "^5.0.0" }\n}\n' },
        ]
    },
    {
        id: 'fastapi',
        name: 'REST API',
        desc: 'Python / FastAPI',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>`,
        files: [
            { name: 'main.py', content: 'from fastapi import FastAPI\n\napp = FastAPI()\n\n@app.get("/")\ndef root():\n    return {"message": "Hello World"}\n' },
            { name: 'requirements.txt', content: 'fastapi>=0.100.0\nuvicorn[standard]\npydantic\n' },
        ]
    },
    {
        id: 'express',
        name: 'REST API',
        desc: 'Node.js / Express',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`,
        files: [
            { name: 'index.js', content: 'const express = require("express")\nconst app = express()\n\napp.use(express.json())\n\napp.get("/", (req, res) => {\n  res.json({ message: "Hello World" })\n})\n\napp.listen(3000, () => console.log("Server running on port 3000"))\n' },
            { name: 'package.json', content: '{\n  "name": "express-api",\n  "version": "1.0.0",\n  "main": "index.js",\n  "dependencies": { "express": "^4.18.0" }\n}\n' },
        ]
    },
    {
        id: 'cli',
        name: 'CLIツール',
        desc: 'Python コマンドラインアプリ',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`,
        files: [
            { name: 'main.py', content: 'import argparse\n\ndef main():\n    parser = argparse.ArgumentParser(description="CLIツール")\n    parser.add_argument("input", help="入力")\n    args = parser.parse_args()\n    print(f"入力: {args.input}")\n\nif __name__ == "__main__":\n    main()\n' },
        ]
    },
    {
        id: 'scraper',
        name: 'スクレイパー',
        desc: 'Python / BeautifulSoup',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
        files: [
            { name: 'scraper.py', content: 'import requests\nfrom bs4 import BeautifulSoup\n\ndef scrape(url: str):\n    res = requests.get(url, headers={"User-Agent": "Mozilla/5.0"})\n    soup = BeautifulSoup(res.text, "html.parser")\n    return soup\n\nif __name__ == "__main__":\n    soup = scrape("https://example.com")\n    print(soup.title.text)\n' },
            { name: 'requirements.txt', content: 'requests\nbeautifulsoup4\n' },
        ]
    },
    {
        id: 'linebot',
        name: 'LINE Bot',
        desc: 'Python / LINE Messaging API',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`,
        files: [
            { name: 'main.py', content: 'from flask import Flask, request, abort\nfrom linebot.v3 import WebhookHandler\nfrom linebot.v3.messaging import ApiClient, Configuration, MessagingApi\nfrom linebot.v3.webhooks import MessageEvent, TextMessageContent\nimport os\n\napp = Flask(__name__)\nhandler = WebhookHandler(os.environ["LINE_CHANNEL_SECRET"])\n\n@app.route("/callback", methods=["POST"])\ndef callback():\n    signature = request.headers["X-Line-Signature"]\n    body = request.get_data(as_text=True)\n    handler.handle(body, signature)\n    return "OK"\n\n@handler.add(MessageEvent, message=TextMessageContent)\ndef handle_message(event):\n    # AIに返信ロジックを作ってもらってください\n    pass\n\nif __name__ == "__main__":\n    app.run(port=5000)\n' },
            { name: 'requirements.txt', content: 'flask\nline-bot-sdk\n' },
            { name: '.env.example', content: 'LINE_CHANNEL_SECRET=\nLINE_CHANNEL_ACCESS_TOKEN=\n' },
        ]
    },
    {
        id: 'dataanalysis',
        name: 'データ分析',
        desc: 'Python / pandas + matplotlib',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg>`,
        files: [
            { name: 'analysis.py', content: 'import pandas as pd\nimport matplotlib.pyplot as plt\n\n# データを読み込む\n# df = pd.read_csv("data.csv")\n\n# サンプルデータ\ndf = pd.DataFrame({"x": range(10), "y": [i**2 for i in range(10)]})\n\nprint(df.describe())\n\nplt.figure(figsize=(8, 5))\nplt.plot(df["x"], df["y"])\nplt.title("Sample Plot")\nplt.savefig("output.png")\nplt.show()\n' },
            { name: 'requirements.txt', content: 'pandas\nmatplotlib\nseaborn\nnumpy\n' },
        ]
    },
    {
        id: 'telegrambot',
        name: 'Telegram Bot',
        desc: 'Python / python-telegram-bot',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>`,
        files: [
            { name: 'bot.py', content: 'from telegram import Update\nfrom telegram.ext import ApplicationBuilder, CommandHandler, MessageHandler, filters, ContextTypes\nimport os\n\nasync def start(update: Update, ctx: ContextTypes.DEFAULT_TYPE):\n    await update.message.reply_text("Bot起動中")\n\nasync def echo(update: Update, ctx: ContextTypes.DEFAULT_TYPE):\n    await update.message.reply_text(update.message.text)\n\napp = ApplicationBuilder().token(os.environ["BOT_TOKEN"]).build()\napp.add_handler(CommandHandler("start", start))\napp.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, echo))\napp.run_polling()\n' },
            { name: 'requirements.txt', content: 'python-telegram-bot>=20.0\npython-dotenv\n' },
            { name: '.env.example', content: 'BOT_TOKEN=your_token_here\n' },
        ]
    },
    {
        id: 'blank',
        name: '空白',
        desc: '何でも自由に',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
        files: [
            { name: 'main.py', content: '' },
        ]
    },
];

// ===== STATE =====
const state = {
    projects: [],
    currentProjectId: null,
    currentFile: null,
    apiKeys: [],
    activeProvider: null,
    activeModel: '',
    customPrompt: '',
    theme: 'dark',
    deleteTarget: null,
    pendingApiKeyId: null,
    monacoEditor: null,
    diffMode: false,
    prevFileContent: {},
    isStreaming: false,
    autoMode: { running: false, totalIter: 3, currentIter: 0, goal: '', stopRequested: false },
    pendingDangerFiles: null,
    pendingDangerCallback: null,
    maxMode: false,
    lastUsedTemplate: null,
    pendingImages: [],
    // Piper AI additions
    previewPaneOpen: false,
    github: { token: '', username: '', repo: '', branch: 'main' },
};

// ===== PERSISTENCE =====
let _saveTimer = null;
let _saveInFlight = false;
let _lastSavedAt = null;

function save() {
    try {
        localStorage.setItem('acb_apiKeys', JSON.stringify(state.apiKeys));
        localStorage.setItem('acb_activeProvider', state.activeProvider || '');
        localStorage.setItem('acb_activeModel', state.activeModel || '');
        localStorage.setItem('acb_customPrompt', state.customPrompt || '');
        localStorage.setItem('acb_theme', state.theme || 'dark');
        localStorage.setItem('acb_maxMode', state.maxMode ? '1' : '0');
        localStorage.setItem('acb_lastTpl', state.lastUsedTemplate || '');
    } catch (e) { console.warn('localStorage mirror failed:', e); }

    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(flushSaveToIDB, 400);
}

async function flushSaveToIDB() {
    if (_saveInFlight) { clearTimeout(_saveTimer); _saveTimer = setTimeout(flushSaveToIDB, 200); return; }
    _saveInFlight = true;
    try {
        await idbSet('projects', state.projects);
        await idbSet('apiKeys', state.apiKeys);
        await idbSet('settings', {
            activeProvider: state.activeProvider,
            activeModel: state.activeModel,
            customPrompt: state.customPrompt,
            theme: state.theme,
            maxMode: state.maxMode,
            lastUsedTemplate: state.lastUsedTemplate,
        });
        _lastSavedAt = Date.now();
        updateSaveIndicator(true);
    } catch (e) {
        console.error('IndexedDB save failed:', e);
        updateSaveIndicator(false);
        toast('保存に失敗しました。ストレージ容量を確認してください', 'error', 4000);
    } finally {
        _saveInFlight = false;
    }
}

function updateSaveIndicator(ok) {
    const el = document.getElementById('save-indicator');
    if (!el) return;
    if (ok) {
        el.textContent = `保存済み ${fmtTime(_lastSavedAt)}`;
        el.classList.remove('save-indicator-error');
    } else {
        el.textContent = '保存失敗';
        el.classList.add('save-indicator-error');
    }
}

async function load() {
    try {
        let projects = await idbGet('projects');
        let apiKeys  = await idbGet('apiKeys');
        let settings = await idbGet('settings');

        if (projects === undefined) {
            const lsProjects = localStorage.getItem('acb_projects') || localStorage.getItem('dbb_projects');
            if (lsProjects) { try { projects = JSON.parse(lsProjects); } catch { projects = []; } }
        }
        if (apiKeys === undefined) {
            const lsKeys = localStorage.getItem('acb_apiKeys') || localStorage.getItem('dbb_apiKeys');
            if (lsKeys) { try { apiKeys = JSON.parse(lsKeys); } catch { apiKeys = []; } }
        }

        state.projects = Array.isArray(projects) ? projects : [];
        state.apiKeys  = Array.isArray(apiKeys) ? apiKeys : [];

        if (settings) {
            state.activeProvider   = settings.activeProvider || null;
            state.activeModel      = settings.activeModel || '';
            state.customPrompt     = settings.customPrompt || '';
            state.theme            = settings.theme || 'dark';
            state.maxMode          = !!settings.maxMode;
            state.lastUsedTemplate = settings.lastUsedTemplate || null;
        } else {
            state.activeProvider = localStorage.getItem('acb_activeProvider') || null;
            state.activeModel    = localStorage.getItem('acb_activeModel') || '';
            state.customPrompt   = localStorage.getItem('acb_customPrompt') || '';
            state.theme          = localStorage.getItem('acb_theme') || 'dark';
            state.maxMode        = localStorage.getItem('acb_maxMode') === '1';
            state.lastUsedTemplate = localStorage.getItem('acb_lastTpl') || null;
        }

        // Load GitHub settings
        const ghSettings = await idbGet('github_settings');
        if (ghSettings) {
            state.github.username = ghSettings.username || '';
            state.github.repo     = ghSettings.repo || '';
            state.github.branch   = ghSettings.branch || 'main';
        }
        const ghToken = await idbGet('github_token');
        if (ghToken && typeof ghToken === 'string') state.github.token = ghToken;

        if (projects !== undefined || apiKeys !== undefined) await flushSaveToIDB();
    } catch (e) {
        console.error('Load failed, falling back to empty state:', e);
        state.projects = []; state.apiKeys = [];
    }
}

// ===== AUTO BACKUP =====
const MAX_BACKUPS = 5;
const BACKUP_INTERVAL_MS = 5 * 60 * 1000;

async function createAutoBackup() {
    try {
        if (!state.projects || state.projects.length === 0) return;
        const snapshot = {
            ts: Date.now(),
            projects: state.projects,
            apiKeys: state.apiKeys.map(k => ({ ...k, key: k.key ? '***' : '' })),
        };
        let backups = await idbGet('backups');
        if (!Array.isArray(backups)) backups = [];
        backups.unshift(snapshot);
        backups = backups.slice(0, MAX_BACKUPS);
        await idbSet('backups', backups);
    } catch (e) { console.warn('Auto backup failed:', e); }
}

async function listBackups() {
    const backups = await idbGet('backups');
    return Array.isArray(backups) ? backups : [];
}

async function restoreBackup(ts) {
    const backups = await listBackups();
    const snap = backups.find(b => b.ts === ts);
    if (!snap) { toast('バックアップが見つかりません', 'error'); return; }
    state.projects = snap.projects;
    await flushSaveToIDB();
    renderProjects();
    toast(`${new Date(ts).toLocaleString('ja-JP')} の状態に戻しました`, 'warning', 4000);
}

function initAutoBackup() {
    createAutoBackup();
    setInterval(createAutoBackup, BACKUP_INTERVAL_MS);
    window.addEventListener('beforeunload', () => { createAutoBackup(); });
}

// ===== UTILS =====
const genId = () => Math.random().toString(36).slice(2,9) + Date.now().toString(36);
const fmtTime = ts => new Date(ts).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'});
const fmtDate = ts => new Date(ts).toLocaleDateString('ja-JP',{month:'short',day:'numeric'});
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const delay = ms => new Promise(r => setTimeout(r, ms));

function getLang(filename) {
    const ext = (filename||'').split('.').pop().toLowerCase();
    return {py:'python',js:'javascript',ts:'typescript',jsx:'javascript',tsx:'typescript',json:'json',sh:'shell',bash:'shell',md:'markdown',yml:'yaml',yaml:'yaml',txt:'plaintext',env:'plaintext',toml:'toml',html:'html',css:'css',rs:'rust',go:'go',rb:'ruby',java:'java',cpp:'cpp',c:'c',cs:'csharp'}[ext] || 'plaintext';
}

// ===== LINT / DIAGNOSTICS BADGES =====
function updateLintBadges() {
    if (!state.monacoEditor || typeof monaco === 'undefined') return;
    const model = state.monacoEditor.getModel();
    if (!model) return;

    const markers = monaco.editor.getModelMarkers({ resource: model.uri });
    const errorCount = markers.filter(m => m.severity === monaco.MarkerSeverity.Error).length;
    const warningCount = markers.filter(m => m.severity === monaco.MarkerSeverity.Warning).length;

    const bar = document.getElementById('editor-status-bar');
    const errEl = document.getElementById('status-errors');
    const warnEl = document.getElementById('status-warnings');
    if (bar && errEl && warnEl) {
        errEl.textContent = `エラー ${errorCount}`;
        warnEl.textContent = `警告 ${warningCount}`;
        bar.classList.remove('has-errors', 'has-warnings');
        if (errorCount > 0) bar.classList.add('has-errors');
        else if (warningCount > 0) bar.classList.add('has-warnings');
    }

    if (state.currentFile) {
        const tab = document.querySelector(`.file-tab[data-filename="${cssEscapeAttr(state.currentFile)}"]`);
        if (tab) {
            tab.querySelectorAll('.tab-error-badge, .tab-warn-badge').forEach(b => b.remove());
            if (errorCount > 0) {
                const badge = document.createElement('span');
                badge.className = 'tab-error-badge';
                badge.textContent = errorCount > 99 ? '99+' : String(errorCount);
                tab.appendChild(badge);
            } else if (warningCount > 0) {
                const badge = document.createElement('span');
                badge.className = 'tab-warn-badge';
                badge.textContent = warningCount > 99 ? '99+' : String(warningCount);
                tab.appendChild(badge);
            }
        }
    }
}

function cssEscapeAttr(str) {
    return String(str).replace(/["\\]/g, '\\$&');
}

// ===== DANGER DETECTION =====
const DANGER_PATTERNS = [
    { re: /os\.system\s*\(|subprocess\.(run|Popen|call)\s*\(.*shell\s*=\s*True/i, msg: 'シェルコマンドの実行 (shell=True)' },
    { re: /rm\s+-rf|rmdir\s+\/|del\s+\/[Ss]/i, msg: 'ファイル・ディレクトリの強制削除コマンド' },
    { re: /eval\s*\(|exec\s*\(/i, msg: '動的コード実行 (eval/exec)' },
    { re: /import\s+ctypes|__import__\s*\(/i, msg: '低レベルシステムアクセス (ctypes)' },
    { re: /DROP\s+TABLE|DELETE\s+FROM\s+\w+\s*;/i, msg: 'データベースの破壊的操作' },
    { re: /localStorage\.clear\(\)|sessionStorage\.clear\(\)/i, msg: 'ストレージの全削除' },
    { re: /(https?:\/\/[^\s"']+)\s*\/\s*(token|password|secret|credential)/i, msg: '機密情報の外部送信の可能性' },
];

function detectDanger(code) {
    const found = [];
    for (const p of DANGER_PATTERNS) {
        if (p.re.test(code)) found.push(p.msg);
    }
    return found;
}

// ===== TOAST =====
function toast(msg, type = 'success', duration = 2500) {
    const icons = {
        success: '<svg class="icon icon-sm toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>',
        error:   '<svg class="icon icon-sm toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>',
        warning: '<svg class="icon icon-sm toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    };
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = (icons[type] || '') + esc(msg);
    document.getElementById('toast-container').appendChild(el);
    setTimeout(() => { el.classList.add('toast-out'); setTimeout(() => el.remove(), 300); }, duration);
}

// ===== THEME =====
function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    const isDark = theme === 'dark';
    document.querySelectorAll('.icon-sun').forEach(el => el.classList.toggle('hidden', isDark));
    document.querySelectorAll('.icon-moon').forEach(el => el.classList.toggle('hidden', !isDark));
    if (state.monacoEditor) monaco.editor.setTheme(isDark ? 'vs-dark' : 'vs');
    save();
}
function toggleTheme() { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); }

// ===== SCREEN =====
function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
}

// ===== MODALS =====
const openModal  = id => document.getElementById(id)?.classList.remove('hidden');
const closeModal = id => document.getElementById(id)?.classList.add('hidden');

// ===== MONACO EDITOR =====
function initMonaco() {
    return new Promise(resolve => {
        if (typeof monaco === 'undefined') {
            setTimeout(() => initMonaco().then(resolve), 200);
            return;
        }
        const isDark = state.theme === 'dark';
        state.monacoEditor = monaco.editor.create(document.getElementById('monaco-editor'), {
            value: '',
            language: 'python',
            theme: isDark ? 'vs-dark' : 'vs',
            fontSize: 13,
            fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
            lineHeight: 22,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            automaticLayout: true,
            padding: { top: 12, bottom: 12 },
            renderLineHighlight: 'line',
            smoothScrolling: true,
            cursorSmoothCaretAnimation: 'on',
        });

        state.monacoEditor.onDidChangeModelContent(() => {
            if (state.isStreaming) return;
            const proj = getProj();
            if (!proj || !state.currentFile) return;
            const file = proj.files.find(f => f.name === state.currentFile);
            if (file) { file.content = state.monacoEditor.getValue(); save(); }
            clearTimeout(state._lintTimer);
            state._lintTimer = setTimeout(updateLintBadges, 800);
        });

        state.monacoEditor.onDidChangeCursorPosition(e => {
            const pos = e.position;
            const el = document.getElementById('status-pos');
            if (el) el.textContent = `行 ${pos.lineNumber}, 列 ${pos.column}`;
        });

        monaco.editor.onDidChangeMarkers(() => {
            clearTimeout(state._lintTimer);
            state._lintTimer = setTimeout(updateLintBadges, 300);
        });

        resolve();
    });
}

function setEditorContent(content, filename) {
    if (!state.monacoEditor) return;
    const lang = getLang(filename);
    const model = state.monacoEditor.getModel();
    if (model) {
        monaco.editor.setModelLanguage(model, lang);
        state.monacoEditor.setValue(content || '');
    }
}

// ===== HOME =====
function renderTemplates() {
    const grid = document.getElementById('template-grid');
    grid.innerHTML = '';
    TEMPLATES.forEach(t => {
        const card = document.createElement('div');
        const isActive = state.lastUsedTemplate === t.id;
        card.className = 'template-card' + (isActive ? ' template-card--active' : '');
        card.title = t.name + ' — ' + t.desc;
        card.innerHTML = `
            <div class="template-icon">${t.icon}</div>
            <div class="template-name">${esc(t.name)}</div>
            <div class="template-desc">${esc(t.desc)}</div>
            ${isActive ? '<div class="template-active-dot"></div>' : ''}`;
        card.addEventListener('click', () => {
            state.lastUsedTemplate = t.id;
            createProjectFromTemplate(t);
        });
        grid.appendChild(card);
    });
}

function createProjectFromTemplate(template) {
    const proj = {
        id: genId(), name: template.name,
        createdAt: Date.now(),
        files: template.files.map(f => ({...f})),
        chatHistory: [],
    };
    state.projects.unshift(proj);
    save(); renderProjects(); openProject(proj.id);
    toast(`「${template.name}」テンプレートを適用しました`);
}

function renderProjects(filter = '') {
    const grid = document.getElementById('projects-grid');
    Array.from(grid.children).forEach(c => { if (c.id !== 'new-project-btn') c.remove(); });

    const list = filter
        ? state.projects.filter(p => p.name.toLowerCase().includes(filter.toLowerCase()))
        : state.projects;

    list.forEach(proj => {
        const card = document.createElement('div');
        card.className = 'project-card';
        card.innerHTML = `
            <div class="project-card-name">${esc(proj.name)}</div>
            <div class="project-card-meta">${proj.files.length} ファイル &middot; ${fmtDate(proj.createdAt)}</div>
            <div class="project-card-actions">
                <button class="project-card-action danger" title="削除">
                    <svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                </button>
            </div>`;
        card.addEventListener('click', e => { if (!e.target.closest('.project-card-action')) openProject(proj.id); });
        card.querySelector('.project-card-action').addEventListener('click', e => {
            e.stopPropagation();
            confirmDelete('project', proj.id, null, `「${proj.name}」を削除しますか？この操作は元に戻せません。`);
        });
        grid.insertBefore(card, document.getElementById('new-project-btn'));
    });
}

// ===== PROJECT =====
function openProject(id) {
    const proj = state.projects.find(p => p.id === id);
    if (!proj) return;
    state.currentProjectId = id;
    document.getElementById('project-title').textContent = proj.name;
    clearPendingImages();

    const chatEl = document.getElementById('chat-messages');
    chatEl.innerHTML = `
        <div class="welcome-message">
            <div class="welcome-icon"><svg class="icon icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg></div>
            <p class="welcome-text">作りたいものを教えてください</p>
            <p class="welcome-hint">AIがコードを生成・改善します</p>
        </div>`;
    proj.chatHistory = cleanHistory(proj.chatHistory);
    save();
    (proj.chatHistory || []).forEach(m => appendMsg(m.role, m.content, m.time, false, m.images));

    state.diffMode = false;
    state.prevFileContent = {};
    state.lastApplySnapshot = null;
    if (_lastSavedAt) updateSaveIndicator(true);

    if (proj.files.length > 0) {
        state.currentFile = proj.files[0].name;
        renderTabs();
        showEditorForFile(proj.files[0]);
    } else {
        showEmptyState();
    }

    updateSendBtn();
    updateBadge();
    showScreen('editor-screen');
    if (typeof refreshHostingUI !== 'undefined') refreshHostingUI();
}

function getProj() { return state.projects.find(p => p.id === state.currentProjectId); }

function showEditorForFile(file) {
    document.getElementById('code-empty-state').classList.add('hidden');
    document.getElementById('monaco-editor').style.display = 'block';
    document.getElementById('current-file-name').textContent = file.name;
    setEditorContent(file.content, file.name);
    generateTerminalCommands();
    const sb = document.getElementById('editor-status-bar');
    if (sb) {
        sb.classList.remove('hidden');
        const langEl = document.getElementById('status-lang');
        if (langEl) langEl.textContent = getLang(file.name);
    }
    setTimeout(updateLintBadges, 500);
    // Auto-refresh inline preview if open
    if (state.previewPaneOpen) refreshPreviewPane();
}

function showEmptyState() {
    document.getElementById('code-empty-state').classList.remove('hidden');
    document.getElementById('monaco-editor').style.display = 'none';
    document.getElementById('file-tabs').innerHTML = '';
    document.getElementById('current-file-name').textContent = '';
    state.currentFile = null;
}

// ===== TABS =====
function renderTabs() {
    const proj = getProj();
    if (!proj) return;
    const container = document.getElementById('file-tabs');
    container.innerHTML = '';
    proj.files.forEach(file => {
        const tab = document.createElement('div');
        const isEmpty = !file.content || file.content.trim() === '';
        tab.className = 'file-tab' + (file.name === state.currentFile ? ' active' : '') + (isEmpty ? ' stale' : '');
        tab.title = isEmpty ? `${file.name} (内容なし)` : file.name;
        tab.dataset.filename = file.name;
        tab.innerHTML = `
            <span>${esc(file.name)}</span>
            <span class="file-tab-close"><svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></span>`;
        tab.addEventListener('click', e => { if (!e.target.closest('.file-tab-close')) switchFile(file.name); });
        tab.querySelector('.file-tab-close').addEventListener('click', e => {
            e.stopPropagation();
            confirmDelete('file', null, file.name, `「${file.name}」を削除しますか？`);
        });
        tab.addEventListener('contextmenu', e => { e.preventDefault(); showTabCtx(e.clientX, e.clientY, file.name); });
        container.appendChild(tab);
    });
}

function showTabCtx(x, y, filename) {
    removeTabCtx();
    const m = document.createElement('div');
    m.className = 'tab-ctx-menu'; m.id = 'tab-ctx-menu';
    m.style.cssText = `left:${x}px;top:${y}px`;
    m.innerHTML = `
        <div class="tab-ctx-item" data-a="rename">名前を変更</div>
        <div class="tab-ctx-item" data-a="download">ダウンロード</div>
        <div class="tab-ctx-item danger" data-a="delete">削除</div>`;
    m.querySelector('[data-a="rename"]').onclick  = () => { removeTabCtx(); openRenameModal(filename); };
    m.querySelector('[data-a="download"]').onclick = () => { removeTabCtx(); downloadFile(filename); };
    m.querySelector('[data-a="delete"]').onclick  = () => { removeTabCtx(); confirmDelete('file', null, filename, `「${filename}」を削除しますか？`); };
    document.body.appendChild(m);
    setTimeout(() => document.addEventListener('click', removeTabCtx, { once: true }), 0);
}
function removeTabCtx() { document.getElementById('tab-ctx-menu')?.remove(); }

function switchFile(name) {
    const proj = getProj();
    if (!proj) return;
    const file = proj.files.find(f => f.name === name);
    if (!file) return;

    if (state.monacoEditor && state.currentFile) {
        const cur = proj.files.find(f => f.name === state.currentFile);
        if (cur) { cur.content = state.monacoEditor.getValue(); save(); }
    }

    state.currentFile = name;
    renderTabs();
    showEditorForFile(file);
}

function addFile(name) {
    const proj = getProj();
    if (!proj) return;
    if (proj.files.find(f => f.name === name)) { toast(`「${name}」はすでに存在します`, 'error'); return; }
    proj.files.push({ name, content: '' });
    save(); renderTabs(); switchFile(name);
    toast(`「${name}」を追加しました`);
}

function openRenameModal(filename) {
    state.deleteTarget = { type: 'rename', filename };
    document.getElementById('rename-file-input').value = filename;
    openModal('rename-file-modal');
}

function renameFile(oldName, newName) {
    const proj = getProj();
    if (!proj) return;
    if (proj.files.find(f => f.name === newName)) { toast(`「${newName}」はすでに存在します`, 'error'); return; }
    const file = proj.files.find(f => f.name === oldName);
    if (!file) return;
    file.name = newName;
    if (state.currentFile === oldName) {
        state.currentFile = newName;
        document.getElementById('current-file-name').textContent = newName;
        setEditorContent(file.content, newName);
    }
    save(); renderTabs();
    toast(`「${oldName}」を「${newName}」に変更しました`);
}

function downloadFile(filename) {
    const proj = getProj();
    if (!proj) return;
    const file = proj.files.find(f => f.name === filename);
    if (!file) return;
    const content = (filename === state.currentFile && state.monacoEditor)
        ? state.monacoEditor.getValue() : file.content;
    const blob = new Blob([content], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename; a.click(); URL.revokeObjectURL(a.href);
    toast(`「${filename}」をダウンロードしました`);
}

// ===== CLEANUP TABS =====
function openCleanupModal() {
    const proj = getProj();
    if (!proj) return;
    const list = document.getElementById('cleanup-file-list');
    list.innerHTML = '';
    if (proj.files.length === 0) { toast('ファイルがありません', 'warning'); return; }

    proj.files.forEach(file => {
        const isEmpty = !file.content || file.content.trim() === '';
        const item = document.createElement('label');
        item.className = 'cleanup-file-item';
        item.innerHTML = `
            <input type="checkbox" value="${esc(file.name)}" ${isEmpty ? 'checked' : ''}>
            <span class="cleanup-file-name">${esc(file.name)}</span>
            <span class="cleanup-file-size">${file.content ? file.content.length + ' chars' : '0'}</span>
            ${isEmpty ? '<span class="cleanup-file-empty">内容なし</span>' : ''}`;
        const cb = item.querySelector('input');
        cb.addEventListener('change', () => item.classList.toggle('selected', cb.checked));
        if (isEmpty) item.classList.add('selected');
        list.appendChild(item);
    });
    openModal('cleanup-modal');
}

function executeCleanup() {
    const proj = getProj();
    if (!proj) return;
    const checks = document.querySelectorAll('#cleanup-file-list input[type="checkbox"]:checked');
    const toDelete = Array.from(checks).map(c => c.value);
    if (toDelete.length === 0) { toast('削除するファイルが選択されていません', 'warning'); return; }

    const names = toDelete.join('、');
    confirmDelete('files-bulk', null, toDelete, `以下のファイルを削除しますか？\n${names}`);
    closeModal('cleanup-modal');
}

// ===== DELETE CONFIRM =====
function confirmDelete(type, id, extra, message) {
    state.deleteTarget = { type, id, extra };
    document.getElementById('delete-confirm-message').textContent = message;
    openModal('delete-confirm-modal');
}

function executeDelete() {
    const t = state.deleteTarget;
    if (!t) return;
    if (t.type === 'project') {
        const name = state.projects.find(p => p.id === t.id)?.name;
        state.projects = state.projects.filter(p => p.id !== t.id);
        save(); renderProjects();
        toast(`「${name}」を削除しました`, 'warning');
    } else if (t.type === 'file') {
        deleteSingleFile(t.extra);
    } else if (t.type === 'files-bulk') {
        const proj = getProj();
        if (!proj) return;
        t.extra.forEach(name => { proj.files = proj.files.filter(f => f.name !== name); });
        save();
        if (t.extra.includes(state.currentFile)) {
            proj.files.length > 0 ? switchFile(proj.files[0].name) : showEmptyState();
        } else { renderTabs(); }
        toast(`${t.extra.length}個のファイルを削除しました`, 'warning');
    }
    state.deleteTarget = null;
}

function deleteSingleFile(filename) {
    const proj = getProj();
    if (!proj) return;
    proj.files = proj.files.filter(f => f.name !== filename);
    save();
    if (state.currentFile === filename) {
        proj.files.length > 0 ? switchFile(proj.files[0].name) : showEmptyState();
    } else { renderTabs(); }
    toast(`「${filename}」を削除しました`, 'warning');
}

// ===== EXPORT / IMPORT =====
function exportProject() {
    const proj = getProj();
    if (!proj) return;
    if (state.monacoEditor && state.currentFile) {
        const file = proj.files.find(f => f.name === state.currentFile);
        if (file) file.content = state.monacoEditor.getValue();
    }
    const data = JSON.stringify(proj, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${proj.name.replace(/\s+/g, '_')}_backup.json`;
    a.click(); URL.revokeObjectURL(a.href);
    toast(`「${proj.name}」をエクスポートしました`);
}

// ===== ZIP DOWNLOAD =====
async function downloadProjectZip() {
    const proj = getProj();
    if (!proj) return;

    if (state.monacoEditor && state.currentFile) {
        const file = proj.files.find(f => f.name === state.currentFile);
        if (file) file.content = state.monacoEditor.getValue();
    }

    if (proj.files.length === 0) { toast('ファイルがありません', 'warning'); return; }

    try {
        const JSZip = await loadJSZip();
        const zip = new JSZip();
        const folderName = proj.name.replace(/\s+/g, '_').replace(/[^\w\-_.]/g, '') || 'project';
        const folder = zip.folder(folderName);

        proj.files.forEach(file => { folder.file(file.name, file.content || ''); });

        if (!proj.files.find(f => f.name === 'README.md')) {
            const hasPy = proj.files.some(f => f.name.endsWith('.py'));
            const hasJs = proj.files.some(f => f.name.endsWith('.js'));
            const readmeContent = [
                `# ${proj.name}`,
                '',
                '## セットアップ',
                hasPy ? '```bash\npip install -r requirements.txt\npython main.py\n```' : '',
                hasJs ? '```bash\nnpm install\nnode index.js\n```' : '',
                '',
                `生成日: ${new Date().toLocaleDateString('ja-JP')}`,
            ].join('\n');
            folder.file('README.md', readmeContent);
        }

        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${folderName}.zip`;
        a.click(); URL.revokeObjectURL(a.href);
        toast(`「${proj.name}」をZIPでダウンロードしました (${proj.files.length}ファイル)`);
    } catch (err) {
        console.error(err);
        toast('ZIPの生成に失敗しました: ' + err.message, 'error');
    }
}

function loadJSZip() {
    return new Promise((resolve, reject) => {
        if (window.JSZip) { resolve(window.JSZip); return; }
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
        script.onload = () => resolve(window.JSZip);
        script.onerror = () => reject(new Error('JSZipの読み込みに失敗しました'));
        document.head.appendChild(script);
    });
}

function importProject(file) {
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const proj = JSON.parse(e.target.result);
            if (!proj.id || !proj.name || !Array.isArray(proj.files)) throw new Error('Invalid format');
            proj.id = genId();
            proj.createdAt = Date.now();
            state.projects.unshift(proj);
            save(); renderProjects();
            toast(`「${proj.name}」をインポートしました`);
        } catch { toast('インポートに失敗しました', 'error'); }
    };
    reader.readAsText(file);
}

// ===== DIFF MODE =====
function toggleDiff() {
    const proj = getProj();
    if (!proj || !state.currentFile) return;
    state.diffMode = !state.diffMode;
    const btn = document.getElementById('diff-toggle-btn');
    if (state.diffMode) {
        state.monacoEditor.updateOptions({ readOnly: true });
        btn.querySelector('span').textContent = '編集に戻る';
        btn.style.background = 'var(--accent-dim)';
        toast('差分表示モード (直前のAI生成との比較)', 'warning');
    } else {
        state.monacoEditor.updateOptions({ readOnly: false });
        btn.querySelector('span').textContent = '差分';
        btn.style.background = '';
    }
}

// ===== TERMINAL / COMMANDS =====
function generateTerminalCommands() {
    const proj = getProj();
    if (!proj) return;
    const hasPy  = proj.files.some(f => f.name.endsWith('.py'));
    const hasJs  = proj.files.some(f => f.name.endsWith('.js') || f.name.endsWith('.ts'));
    const hasReq = proj.files.some(f => f.name === 'requirements.txt');
    const hasPkg = proj.files.some(f => f.name === 'package.json');

    const lines = [];
    if (hasPy) {
        lines.push({ type: 'section', text: '# Python' });
        if (hasReq) lines.push({ type: 'cmd', prompt: '$', cmd: 'pip install -r requirements.txt' });
        lines.push({ type: 'cmd', prompt: '$', cmd: 'python main.py' });
    }
    if (hasJs) {
        lines.push({ type: 'section', text: '# Node.js' });
        if (hasPkg) lines.push({ type: 'cmd', prompt: '$', cmd: 'npm install' });
        lines.push({ type: 'cmd', prompt: '$', cmd: 'node index.js' });
    }

    const terminal = document.getElementById('terminal-content');
    if (!terminal) return;
    terminal.innerHTML = lines.map(l => {
        if (l.type === 'section') return `<div class="terminal-line section">${esc(l.text)}</div>`;
        return `<div class="terminal-line"><span class="prompt">${esc(l.prompt)}</span> <span class="cmd">${esc(l.cmd)}</span></div>`;
    }).join('');

    if (lines.length > 0) {
        document.getElementById('terminal-panel').classList.add('visible');
    }
}

// ===== PROGRESS =====
let _progSteps = [];
function showProg() {
    const p = document.getElementById('review-progress');
    if (p) p.style.display = 'block';
}
function hideProg() {
    const p = document.getElementById('review-progress');
    if (p) p.style.display = 'none';
}
function setProg(step, pct) {
    const fill = document.getElementById('progress-fill');
    if (fill) fill.style.width = pct + '%';
    const steps = document.querySelectorAll('.review-step');
    steps.forEach((s, i) => {
        s.classList.remove('active', 'done');
        if (i + 1 < step) s.classList.add('done');
        else if (i + 1 === step) s.classList.add('active');
    });
}

// ===== CHAT MESSAGES =====
function cleanHistory(hist) {
    if (!Array.isArray(hist)) return [];
    return hist.filter(m => m && m.role && (m.content || m.images));
}

function appendMsg(role, content, time, scroll = true, images = null) {
    const chatEl = document.getElementById('chat-messages');
    const msg = document.createElement('div');
    msg.className = `chat-msg chat-msg--${role}`;

    let imgHtml = '';
    if (images && images.length > 0) {
        imgHtml = `<div class="chat-msg-images">${images.map(img =>
            `<img src="${img.dataUrl}" alt="${esc(img.name)}" onclick="showLightbox('${img.dataUrl}')">`
        ).join('')}</div>`;
    }

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    if (imgHtml) bubble.innerHTML = imgHtml;
    bubble.innerHTML += renderMarkdown(content || '');

    const timeEl = document.createElement('div');
    timeEl.className = 'chat-msg-time';
    timeEl.textContent = time || fmtTime(Date.now());

    msg.appendChild(bubble);
    msg.appendChild(timeEl);
    chatEl.appendChild(msg);

    if (scroll) chatEl.scrollTop = chatEl.scrollHeight;

    // Save to history
    const proj = getProj();
    if (proj && role !== 'system') {
        if (!proj.chatHistory) proj.chatHistory = [];
        proj.chatHistory.push({ role, content: content || '', time: time || fmtTime(Date.now()), images: images || null });
        save();
    }
}

function appendSystemMsg(text) {
    const chatEl = document.getElementById('chat-messages');
    const msg = document.createElement('div');
    msg.className = 'chat-msg chat-msg--system';
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = text;
    msg.appendChild(bubble);
    chatEl.appendChild(msg);
    chatEl.scrollTop = chatEl.scrollHeight;
}

function appendStreamingMsg() {
    const chatEl = document.getElementById('chat-messages');
    const msg = document.createElement('div');
    msg.className = 'chat-msg chat-msg--assistant';
    msg.id = 'streaming-msg';
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble streaming-cursor';
    msg.appendChild(bubble);
    chatEl.appendChild(msg);
    chatEl.scrollTop = chatEl.scrollHeight;
    return bubble;
}

function finalizeStreamingMsg(bubble, fullText) {
    if (!bubble) return;
    bubble.classList.remove('streaming-cursor');
    bubble.innerHTML = renderMarkdown(fullText);
    const msg = document.getElementById('streaming-msg');
    if (msg) {
        msg.id = '';
        const timeEl = document.createElement('div');
        timeEl.className = 'chat-msg-time';
        timeEl.textContent = fmtTime(Date.now());
        msg.appendChild(timeEl);
    }
    document.getElementById('chat-messages').scrollTop = 99999;
    const proj = getProj();
    if (proj) {
        if (!proj.chatHistory) proj.chatHistory = [];
        proj.chatHistory.push({ role: 'assistant', content: fullText, time: fmtTime(Date.now()) });
        save();
    }
}

function showTyping() {
    const chatEl = document.getElementById('chat-messages');
    const div = document.createElement('div');
    div.className = 'chat-msg chat-msg--assistant';
    div.id = 'typing-indicator';
    div.innerHTML = `<div class="chat-typing"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div>`;
    chatEl.appendChild(div);
    chatEl.scrollTop = chatEl.scrollHeight;
}
function hideTyping() { document.getElementById('typing-indicator')?.remove(); }

function showLightbox(src) {
    const lb = document.createElement('div');
    lb.className = 'image-lightbox';
    lb.innerHTML = `<img src="${src}" alt="preview">`;
    lb.addEventListener('click', () => lb.remove());
    document.body.appendChild(lb);
}

// ===== MARKDOWN RENDERER =====
function renderMarkdown(text) {
    if (!text) return '';
    let html = '';
    const lines = text.split('\n');
    let inCode = false;
    let codeLang = '';
    let codeLines = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith('```')) {
            if (!inCode) {
                inCode = true;
                codeLang = line.slice(3).trim();
                codeLines = [];
            } else {
                inCode = false;
                const escaped = codeLines.map(l => esc(l)).join('\n');
                html += `<div class="md-codeblock">
                    <div class="md-codeblock-header">
                        <span class="md-lang">${esc(codeLang || 'code')}</span>
                        <button class="md-copy-btn" onclick="copyMdCode(this)">コピー</button>
                    </div>
                    <pre class="md-pre"><code>${escaped}</code></pre>
                </div>`;
                codeLines = [];
                codeLang = '';
            }
            continue;
        }
        if (inCode) { codeLines.push(line); continue; }

        if (line.startsWith('### ')) html += `<div class="md-h3">${esc(line.slice(4))}</div>`;
        else if (line.startsWith('## ')) html += `<div class="md-h2">${esc(line.slice(3))}</div>`;
        else if (line.startsWith('# ')) html += `<div class="md-h1">${esc(line.slice(2))}</div>`;
        else if (line.startsWith('- ') || line.startsWith('* ')) html += `<div class="md-li">${inlineMarkdown(line.slice(2))}</div>`;
        else if (line.trim() === '') html += '<br>';
        else html += `<div>${inlineMarkdown(line)}</div>`;
    }

    if (inCode && codeLines.length > 0) {
        html += `<div class="md-codeblock"><pre class="md-pre"><code>${codeLines.map(l => esc(l)).join('\n')}</code></pre></div>`;
    }

    return html;
}

function inlineMarkdown(text) {
    return esc(text).replace(/`([^`]+)`/g, '<span class="md-inline">$1</span>');
}

function copyMdCode(btn) {
    const pre = btn.closest('.md-codeblock').querySelector('pre code');
    if (!pre) return;
    navigator.clipboard.writeText(pre.textContent).then(() => {
        btn.textContent = 'コピー済み';
        setTimeout(() => { btn.textContent = 'コピー'; }, 1500);
    });
}

// ===== CHAT SEARCH =====
function searchChat(query) {
    const msgs = document.querySelectorAll('.chat-msg');
    msgs.forEach(m => {
        m.classList.remove('highlight');
        if (query && m.textContent.toLowerCase().includes(query.toLowerCase())) {
            m.classList.add('highlight');
        }
    });
}

// ===== SEND BUTTON STATE =====
function updateSendBtn() {
    const btn = document.getElementById('send-btn');
    if (!btn) return;
    btn.disabled = state.isStreaming || (!state.activeProvider);
}

// ===== BADGE =====
function updateBadge() {
    const badge = document.getElementById('provider-badge');
    if (!badge) return;
    const provider = state.apiKeys.find(k => k.id === state.activeProvider);
    if (provider && state.activeModel) {
        badge.textContent = state.activeModel.split('/').pop().slice(0, 20);
        badge.classList.add('active');
    } else {
        badge.textContent = 'APIキー未設定';
        badge.classList.remove('active');
    }
}

// ===== SYSTEM PROMPT =====
function buildSysPrompt(isAutoIter = false, iterNum = 1, totalIter = 1, goal = '') {
    const proj = getProj();
    const filesList = proj ? proj.files.map(f => {
        const content = (f.name === state.currentFile && state.monacoEditor)
            ? state.monacoEditor.getValue() : f.content;
        return `=== ${f.name} ===\n${content || '(空)'}`;
    }).join('\n\n') : '';

    const custom = state.customPrompt ? `\n\n追加指示:\n${state.customPrompt}` : '';
    const maxModeExtra = state.maxMode ? '\n\n[MAX MODEオン] 最高品質・最大深度で作業。詳細なコメント、エラーハンドリング、エッジケース対応を含めること。' : '';
    const autoExtra = isAutoIter ? `\n\n[自動反復モード ${iterNum}/${totalIter}] 目標: ${goal || 'コードを改善する'}` : '';

    return `あなたはPiper AIです。自律型AIコード生成エージェントです。ユーザーのコードを生成・改善・デバッグします。

現在のプロジェクトファイル:
${filesList || '(ファイルなし)'}

コード出力のルール:
- ファイルを生成・変更する場合は必ず以下の形式で出力:
\`\`\`filename: ファイル名
コード内容
\`\`\`
- 複数ファイルを同時に変更できます
- ファイルを削除する場合は: DELETE: ファイル名
- 説明は日本語で、コードはそのまま出力
- コードは完全な内容を出力（省略しない）${custom}${maxModeExtra}${autoExtra}`;
}

// ===== AI API CALL =====
async function callAIStream(messages, onChunk) {
    const provider = state.apiKeys.find(k => k.id === state.activeProvider);
    if (!provider) throw new Error('APIプロバイダーが設定されていません');
    if (!provider.key) throw new Error('APIキーが入力されていません');

    const baseUrl = provider.baseUrl || 'https://api.openai.com/v1';
    const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';

    const body = {
        model: state.activeModel,
        messages,
        stream: true,
        max_tokens: state.maxMode ? 8192 : 4096,
        temperature: state.maxMode ? 0.9 : 0.7,
    };

    const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${provider.key}` },
        body: JSON.stringify(body),
    });

    if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`API Error ${resp.status}: ${errText.slice(0, 200)}`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let full = '';

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');
        for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const data = line.slice(6).trim();
            if (data === '[DONE]') break;
            try {
                const json = JSON.parse(data);
                const delta = json.choices?.[0]?.delta?.content || '';
                if (delta) { full += delta; onChunk(full); }
            } catch {}
        }
    }

    return full;
}

async function callAI(messages) {
    const provider = state.apiKeys.find(k => k.id === state.activeProvider);
    if (!provider) throw new Error('APIプロバイダーが設定されていません');

    const baseUrl = provider.baseUrl || 'https://api.openai.com/v1';
    const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';

    const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${provider.key}` },
        body: JSON.stringify({ model: state.activeModel, messages, max_tokens: 4096 }),
    });

    if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`API Error ${resp.status}: ${errText.slice(0, 200)}`);
    }

    const data = await resp.json();
    return data.choices?.[0]?.message?.content || '';
}

// ===== FILE PARSER =====
function parseFiles(response) {
    const files = [];
    const regex = /```(?:filename:\s*(.+?)\n|(\S+\.[\w]+)\n)([\s\S]*?)```/g;
    let match;
    while ((match = regex.exec(response)) !== null) {
        const filename = (match[1] || match[2] || '').trim();
        const code = match[3] || '';
        if (filename && !filename.match(/^(bash|shell|sh|text|json|output)$/i)) {
            files.push({ filename, code });
        }
    }
    return files;
}

function parseDeleteFiles(response) {
    const deletes = [];
    const regex = /^DELETE:\s*(.+)$/gm;
    let match;
    while ((match = regex.exec(response)) !== null) {
        deletes.push(match[1].trim());
    }
    return deletes;
}

// ===== APPLY FILES =====
async function applyFiles(parsedFiles, rawResponse) {
    const proj = getProj();
    if (!proj) return;

    // Danger check
    for (const { code } of parsedFiles) {
        const dangers = detectDanger(code);
        if (dangers.length > 0) {
            const proceed = confirm(`警告: 以下の危険なパターンが検出されました:\n${dangers.join('\n')}\n\nそれでも適用しますか？`);
            if (!proceed) return;
        }
    }

    const rollbackSnapshot = JSON.parse(JSON.stringify(proj.files));

    const toDelete = parseDeleteFiles(rawResponse);
    if (toDelete.length > 0) {
        toDelete.forEach(name => {
            const idx = proj.files.findIndex(f => f.name === name);
            if (idx !== -1) {
                proj.files.splice(idx, 1);
                if (state.currentFile === name) state.currentFile = null;
            }
        });
        if (toDelete.length > 0) toast(`不要ファイルを削除: ${toDelete.join(', ')}`, 'warning');
    }

    parsedFiles.forEach(({ filename, code }) => {
        const name = filename || state.currentFile || 'main.py';
        const existing = proj.files.find(f => f.name === name);
        if (existing) {
            state.prevFileContent[name] = existing.content;
            existing.content = code;
        } else {
            proj.files.push({ name, content: code });
        }
    });

    state.lastApplySnapshot = { projectId: proj.id, files: rollbackSnapshot, ts: Date.now() };

    save(); renderTabs();

    const firstName = parsedFiles[0].filename || state.currentFile || proj.files[0]?.name;
    if (firstName) {
        state.currentFile = firstName;
        const file = proj.files.find(f => f.name === firstName);
        if (file) showEditorForFile(file);
    } else if (proj.files.length > 0) {
        switchFile(proj.files[0].name);
    }
    generateTerminalCommands();

    // Auto-refresh preview pane after AI applies files
    if (state.previewPaneOpen) {
        setTimeout(refreshPreviewPane, 300);
    }
}

// ===== SEND MESSAGE =====
async function sendMessage() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    const images = state.pendingImages.slice();
    if (!text && images.length === 0) return;
    if (state.isStreaming) return;
    if (!state.activeProvider || !state.activeModel) {
        toast('設定からAPIキーとモデルを登録してください', 'error'); return;
    }

    input.value = ''; input.style.height = '';
    clearPendingImages();
    appendMsg('user', text || '(画像のみ)', null, true, images.length ? images : null);

    await runAI(text, false, 1, 1, '', images);
}

function buildUserContent(text, images) {
    if (!images || images.length === 0) return text;
    const content = [];
    if (text) content.push({ type: 'text', text });
    images.forEach(img => content.push({ type: 'image_url', image_url: { url: img.dataUrl } }));
    return content;
}

async function runAI(userText, isAutoIter = false, iterNum = 1, totalIter = 1, goal = '', images = null) {
    const proj = getProj();
    if (!proj) return;

    const history = (proj.chatHistory || []).slice(-20).map(m => ({
        role: m.role,
        content: m.images && m.images.length ? buildUserContent(m.content, m.images) : m.content,
    }));
    const sysPrompt = buildSysPrompt(isAutoIter, iterNum, totalIter, goal);
    const messages = [{ role: 'system', content: sysPrompt }, ...history];
    if (isAutoIter) {
        messages.push({ role: 'user', content: `[自動反復 ${iterNum}/${totalIter}] ${goal || 'コードをさらに改善してください。バグを修正し、エラーハンドリングを強化してください。'}` });
    }

    state.isStreaming = true;
    updateSendBtn();
    showProg(); setProg(1, 20);

    try {
        await delay(200);
        setProg(1, 50);

        let fullResponse = '';
        const streamBubble = appendStreamingMsg();

        try {
            fullResponse = await callAIStream(messages, (partial) => {
                streamBubble.innerHTML = esc(partial).replace(/\n/g, '<br>');
                document.getElementById('chat-messages').scrollTop = 99999;
                setProg(2, 70);
            });
        } catch (streamErr) {
            console.warn('Streaming failed, falling back:', streamErr.message);
            showTyping();
            fullResponse = await callAI(messages);
            hideTyping();
            document.getElementById('streaming-msg')?.remove();
        }

        setProg(3, 90); await delay(150); setProg(3, 100);
        hideProg();

        finalizeStreamingMsg(streamBubble, fullResponse);

        const files = parseFiles(fullResponse);
        if (files.length > 0) {
            await applyFiles(files, fullResponse);
            if (!isAutoIter) toast(`${files.length}個のファイルを更新しました`);
        }

        return fullResponse;
    } catch (err) {
        hideTyping();
        hideProg();
        document.getElementById('streaming-msg')?.remove();
        appendMsg('assistant', `エラーが発生しました:\n${err.message}`);
        toast(err.message, 'error');
        throw err;
    } finally {
        state.isStreaming = false;
        updateSendBtn();
    }
}

// ===== AUTO ITERATION MODE =====
function openAutoModeModal() { openModal('auto-mode-modal'); }

async function startAutoMode() {
    const totalIter = parseInt(document.getElementById('auto-iter-slider').value) || 3;
    const goal = document.getElementById('auto-goal-input').value.trim();
    closeModal('auto-mode-modal');

    if (!state.activeProvider || !state.activeModel) {
        toast('設定からAPIキーとモデルを登録してください', 'error'); return;
    }

    state.autoMode.running = true;
    state.autoMode.totalIter = totalIter;
    state.autoMode.currentIter = 0;
    state.autoMode.goal = goal;
    state.autoMode.stopRequested = false;

    document.getElementById('auto-mode-bar').classList.remove('hidden');
    document.getElementById('auto-iter-total').textContent = totalIter;
    document.getElementById('chat-input').disabled = true;

    appendSystemMsg(`自動反復モード開始 — ${totalIter}回の改善を行います${goal ? '。目標: ' + goal : ''}`);

    try {
        for (let i = 1; i <= totalIter; i++) {
            if (state.autoMode.stopRequested) break;
            state.autoMode.currentIter = i;
            document.getElementById('auto-iter-current').textContent = i;
            document.getElementById('auto-mode-label').textContent = `第${i}回 改善中...`;
            appendSystemMsg(`[ 改善 ${i}/${totalIter} ] 修正中...`);
            await runAI('', true, i, totalIter, goal);
            if (i < totalIter && !state.autoMode.stopRequested) await delay(800);
        }
    } catch (err) {
        console.error('Auto mode error:', err);
    } finally {
        state.autoMode.running = false;
        document.getElementById('auto-mode-bar').classList.add('hidden');
        document.getElementById('chat-input').disabled = false;
        const stopped = state.autoMode.stopRequested;
        const done = state.autoMode.currentIter;
        appendSystemMsg(stopped
            ? `自動反復を停止しました (${done}/${totalIter}回完了)`
            : `自動反復が完了しました (${totalIter}回の改善を実行)`
        );
        if (!stopped) toast(`自動反復完了 — ${totalIter}回の改善を完了しました`);
    }
}

function stopAutoMode() {
    state.autoMode.stopRequested = true;
    document.getElementById('auto-mode-label').textContent = '停止中...';
}

// ===== MAX MODE =====
function toggleMaxMode() {
    state.maxMode = !state.maxMode;
    save();
    applyMaxModeUI();
    if (state.maxMode) {
        toast('MAX モード ON — 最高品質で応答します', 'warning', 3000);
    } else {
        toast('MAX モード OFF', 'success');
    }
}

function applyMaxModeUI() {
    const btn = document.getElementById('max-mode-btn');
    const sendBtn = document.getElementById('send-btn');
    const inputArea = document.querySelector('.chat-input-area');
    const badge = document.getElementById('max-mode-badge');

    if (state.maxMode) {
        btn.classList.add('max-mode-active');
        sendBtn.classList.add('send-btn-max');
        inputArea.classList.add('input-area-max');
        badge.classList.remove('hidden');
    } else {
        btn.classList.remove('max-mode-active');
        sendBtn.classList.remove('send-btn-max');
        inputArea.classList.remove('input-area-max');
        badge.classList.add('hidden');
    }
}

// ===== AUTO OPTIMIZE =====
async function autoOptimize() {
    if (state.isStreaming || state.autoMode.running) {
        toast('処理中は実行できません', 'warning'); return;
    }
    if (!state.activeProvider || !state.activeModel) {
        toast('設定からAPIキーとモデルを登録してください', 'error'); return;
    }
    const proj = getProj();
    if (!proj) return;

    const hasCode = proj.files.some(f => f.content && f.content.trim().length > 10);
    if (!hasCode) { toast('最適化するコードがありません', 'warning'); return; }

    const filesStr = proj.files.filter(f => f.content).map(f => `=== ${f.name} ===\n${f.content}`).join('\n\n');
    const optimizePrompt = `以下のコードを3つの観点から分析・最適化してください。
【最適化の観点】1. パフォーマンス — 不要な処理・非効率なアルゴリズム・冗長なループを改善
2. セキュリティ — 脆弱性・インジェクションリスク・不適切な入力検証を修正
3. 可読性・保守性 — 命名の改善・コメントの関数の分割を増強
【出力形式】- 各観点で問題箇所を特定して説明してください
- 修正したコードを「ファイル: ファイル名」形式で出力してください
- 変更箇所の理由を簡潔に説明してください

【対象コード】${filesStr}`;

    appendSystemMsg('自動最適化を開始します — パフォーマンス / セキュリティ / 可読性の3軸で分析中...');

    const proj2 = getProj();
    const history = (proj2.chatHistory || []).slice(-6).map(m => ({ role: m.role, content: m.content }));
    const sysPrompt = buildSysPrompt();
    const messages = [
        { role: 'system', content: sysPrompt },
        ...history,
        { role: 'user', content: optimizePrompt },
    ];

    state.isStreaming = true;
    updateSendBtn();
    showProg(); setProg(1, 20);

    try {
        await delay(200);
        setProg(1, 50);
        let fullResponse = '';
        const streamBubble = appendStreamingMsg();

        try {
            fullResponse = await callAIStream(messages, (partial) => {
                streamBubble.innerHTML = esc(partial).replace(/\n/g, '<br>');
                document.getElementById('chat-messages').scrollTop = 99999;
                setProg(2, 70);
            });
        } catch {
            showTyping();
            fullResponse = await callAI(messages);
            hideTyping();
            document.getElementById('streaming-msg')?.remove();
        }

        setProg(3, 90); await delay(150); setProg(3, 100);
        hideProg();
        finalizeStreamingMsg(streamBubble, fullResponse);

        const files = parseFiles(fullResponse);
        if (files.length > 0) {
            await applyFiles(files, fullResponse);
            toast(`最適化完了 — ${files.length}個のファイルを更新しました`);
        } else {
            toast('最適化の提案が完了しました');
        }

        const p = getProj();
        if (p) {
            if (!p.chatHistory) p.chatHistory = [];
            p.chatHistory.push({ role: 'user', content: '[自動最適化]', time: fmtTime(Date.now()) });
            p.chatHistory.push({ role: 'assistant', content: fullResponse, time: fmtTime(Date.now()) });
            save();
        }
    } catch (err) {
        hideTyping(); hideProg();
        document.getElementById('streaming-msg')?.remove();
        appendMsg('assistant', `エラーが発生しました:\n${err.message}`);
        toast(err.message, 'error');
    } finally {
        state.isStreaming = false;
        updateSendBtn();
    }
}

// ===== COPY CODE =====
function copyCode() {
    const proj = getProj();
    if (!proj || !state.currentFile) return;
    const content = state.monacoEditor ? state.monacoEditor.getValue() : (proj.files.find(f => f.name === state.currentFile)?.content || '');
    if (!content) return;
    navigator.clipboard.writeText(content).then(() => {
        toast('コードをコピーしました');
    }).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = content; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
        toast('コードをコピーしました');
    });
}

// ===== RESIZER =====
function initResizer() {
    const resizer = document.getElementById('panel-resizer');
    const panel   = document.querySelector('.editor-panel');
    let dragging = false, startX = 0, startW = 0;
    resizer.addEventListener('mousedown', e => {
        dragging = true; startX = e.clientX; startW = panel.offsetWidth;
        resizer.classList.add('dragging');
        document.body.style.cssText += 'cursor:col-resize;user-select:none';
    });
    document.addEventListener('mousemove', e => {
        if (!dragging) return;
        panel.style.width = Math.max(280, Math.min(startW + e.clientX - startX, window.innerWidth - 260)) + 'px';
    });
    document.addEventListener('mouseup', () => {
        if (!dragging) return;
        dragging = false; resizer.classList.remove('dragging');
        document.body.style.cursor = ''; document.body.style.userSelect = '';
    });
}

// ===== KEYBOARD SHORTCUTS =====
function initShortcuts() {
    document.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey) {
            if (e.key === 'h' || e.key === 'H') { e.preventDefault(); document.getElementById('home-btn')?.click(); }
            if (e.key === 's' || e.key === 'S') {
                e.preventDefault();
                const proj = getProj();
                if (proj && state.monacoEditor && state.currentFile) {
                    const f = proj.files.find(f => f.name === state.currentFile);
                    if (f) { f.content = state.monacoEditor.getValue(); save(); toast('保存しました'); }
                }
            }
        }
    });

    const ta = document.getElementById('chat-input');
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'; });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } });
}

// ===== MODAL TABS =====
function initModalTabs() {
    document.querySelectorAll('.modal-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const tabId = tab.dataset.tab;
            const modal = tab.closest('.modal');
            modal.querySelectorAll('.modal-tab').forEach(t => t.classList.remove('active'));
            modal.querySelectorAll('.modal-tab-content').forEach(c => c.classList.remove('active'));
            tab.classList.add('active');
            modal.querySelector(`.modal-tab-content[data-tab="${tabId}"]`)?.classList.add('active');
        });
    });
}

// ===== SETTINGS =====
function openSettings() {
    renderApiKeysList();
    renderProviderSelect();
    const cp = document.getElementById('custom-prompt-input');
    if (cp) cp.value = state.customPrompt || '';
    openModal('settings-modal');
    // Populate GitHub tab
    const ghUser = document.getElementById('github-username-input');
    const ghToken = document.getElementById('github-token-input');
    const ghRepo = document.getElementById('github-repo-input');
    const ghBranch = document.getElementById('github-branch-input');
    if (ghUser) ghUser.value = state.github.username || '';
    if (ghToken) ghToken.value = state.github.token ? '••••••••' : '';
    if (ghRepo) ghRepo.value = state.github.repo || '';
    if (ghBranch) ghBranch.value = state.github.branch || 'main';
    renderUsageTab();
    renderBackupList();
}

function renderApiKeysList() {
    const list = document.getElementById('api-keys-list');
    if (!list) return;
    list.innerHTML = '';
    state.apiKeys.forEach(key => {
        const entry = document.createElement('div');
        entry.className = 'api-key-entry';
        entry.innerHTML = `
            <div class="api-key-row">
                <span class="api-key-label">名前</span>
                <input class="api-key-name-input" type="text" value="${esc(key.name)}" placeholder="プロバイダー名" data-id="${key.id}" data-field="name">
                <button class="api-key-delete" data-id="${key.id}" title="削除">
                    <svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                </button>
            </div>
            <div class="api-key-row">
                <span class="api-key-label">URL</span>
                <input class="api-key-url-input" type="text" value="${esc(key.baseUrl)}" placeholder="https://api.openai.com/v1" data-id="${key.id}" data-field="baseUrl">
            </div>
            <div class="api-key-row">
                <span class="api-key-label">APIキー</span>
                <input class="api-key-value-input" type="password" value="${esc(key.key)}" placeholder="sk-..." data-id="${key.id}" data-field="key">
            </div>`;
        entry.querySelectorAll('input').forEach(inp => {
            inp.addEventListener('input', () => {
                const k = state.apiKeys.find(k => k.id === inp.dataset.id);
                if (k) k[inp.dataset.field] = inp.value;
            });
        });
        entry.querySelector('.api-key-delete').addEventListener('click', () => {
            state.apiKeys = state.apiKeys.filter(k => k.id !== key.id);
            if (state.activeProvider === key.id) { state.activeProvider = null; state.activeModel = ''; }
            renderApiKeysList(); renderProviderSelect(); updateBadge(); updateSendBtn();
        });
        list.appendChild(entry);
    });
}

function renderProviderSelect() {
    const sel = document.getElementById('active-provider-select');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- 選択 --</option>';
    state.apiKeys.forEach(k => {
        const opt = document.createElement('option');
        opt.value = k.id;
        opt.textContent = k.name || k.baseUrl;
        if (k.id === state.activeProvider) opt.selected = true;
        sel.appendChild(opt);
    });
}

function saveSettings() {
    const sel = document.getElementById('active-provider-select');
    const modelInput = document.getElementById('active-model-input');
    const cpInput = document.getElementById('custom-prompt-input');

    if (sel) state.activeProvider = sel.value || null;
    if (modelInput) state.activeModel = modelInput.value.trim();
    if (cpInput) state.customPrompt = cpInput.value.trim();

    save();
    updateBadge();
    updateSendBtn();
    closeModal('settings-modal');
    toast('設定を保存しました');
}

async function renderUsageTab() {
    const grid = document.getElementById('usage-stats-grid');
    if (!grid) return;
    const usage = await idbGet('usage') || {};
    const today = todayKey();
    const todayUsage = usage[today] || { prompt: 0, completion: 0, requests: 0 };
    grid.innerHTML = `
        <div class="usage-stat-card"><div class="usage-stat-value">${todayUsage.requests}</div><div class="usage-stat-label">リクエスト数</div></div>
        <div class="usage-stat-card"><div class="usage-stat-value">${(todayUsage.prompt || 0).toLocaleString()}</div><div class="usage-stat-label">入力トークン</div></div>
        <div class="usage-stat-card"><div class="usage-stat-value">${(todayUsage.completion || 0).toLocaleString()}</div><div class="usage-stat-label">出力トークン</div></div>`;
}

function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

async function renderBackupList() {
    const list = document.getElementById('backup-list');
    if (!list) return;
    const backups = await listBackups();
    if (backups.length === 0) { list.innerHTML = '<div style="font-size:12px;color:var(--text-muted);">バックアップなし</div>'; return; }
    list.innerHTML = backups.map(b => `
        <div class="backup-item">
            <div class="backup-item-info">
                <div class="backup-item-time">${new Date(b.ts).toLocaleString('ja-JP')}</div>
                <div class="backup-item-meta">${b.projects?.length || 0} プロジェクト</div>
            </div>
            <button class="backup-item-restore" onclick="restoreBackup(${b.ts});closeModal('settings-modal')">復元</button>
        </div>`).join('');
}

// ===== NOTIFICATION =====
function showNotif(title, message, apiKeyId) {
    state.pendingApiKeyId = apiKeyId;
    document.getElementById('notification-title').textContent = title;
    document.getElementById('notification-message').textContent = message;
    document.getElementById('notification-banner').classList.remove('hidden');
}
function hideNotif() {
    document.getElementById('notification-banner').classList.add('hidden');
    state.pendingApiKeyId = null;
}

// ===== IMAGE ATTACHMENTS =====
function initImageAttachments() {
    const btn = document.getElementById('attach-image-btn');
    const input = document.getElementById('image-file-input');
    if (!btn || !input) return;

    btn.addEventListener('click', () => input.click());
    input.addEventListener('change', e => {
        Array.from(e.target.files).forEach(file => {
            const reader = new FileReader();
            reader.onload = ev => {
                state.pendingImages.push({ id: genId(), dataUrl: ev.target.result, name: file.name });
                renderPendingImages();
            };
            reader.readAsDataURL(file);
        });
        input.value = '';
    });

    // Drag-drop onto chat
    const chatPanel = document.querySelector('.chat-panel');
    if (!chatPanel) return;
    chatPanel.addEventListener('dragover', e => { e.preventDefault(); chatPanel.classList.add('image-drag-over'); });
    chatPanel.addEventListener('dragleave', () => chatPanel.classList.remove('image-drag-over'));
    chatPanel.addEventListener('drop', e => {
        e.preventDefault();
        chatPanel.classList.remove('image-drag-over');
        Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/')).forEach(file => {
            const reader = new FileReader();
            reader.onload = ev => {
                state.pendingImages.push({ id: genId(), dataUrl: ev.target.result, name: file.name });
                renderPendingImages();
            };
            reader.readAsDataURL(file);
        });
    });
}

function renderPendingImages() {
    const area = document.getElementById('image-preview-area');
    if (!area) return;
    if (state.pendingImages.length === 0) { area.innerHTML = ''; return; }
    area.innerHTML = state.pendingImages.map(img => `
        <div class="image-preview-item">
            <img src="${img.dataUrl}" alt="${esc(img.name)}">
            <button class="image-preview-remove" onclick="removePendingImage('${img.id}')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
        </div>`).join('');
    const attachBtn = document.getElementById('attach-image-btn');
    if (attachBtn) attachBtn.classList.toggle('has-images', state.pendingImages.length > 0);
}

function removePendingImage(id) {
    state.pendingImages = state.pendingImages.filter(img => img.id !== id);
    renderPendingImages();
}

function clearPendingImages() {
    state.pendingImages = [];
    renderPendingImages();
}

// ===== PIPER AI: INLINE PREVIEW PANE =====
function togglePreviewPane() {
    state.previewPaneOpen = !state.previewPaneOpen;
    const pane = document.getElementById('preview-pane');
    if (!pane) return;

    if (state.previewPaneOpen) {
        pane.classList.remove('hidden');
        refreshPreviewPane();
        toast('インラインプレビュー表示', 'success', 1500);
    } else {
        pane.classList.add('hidden');
        toast('プレビューを閉じました', 'success', 1200);
    }

    // Update preview button appearance
    const btn = document.getElementById('preview-btn');
    if (btn) {
        btn.style.background = state.previewPaneOpen ? 'rgba(59,165,92,0.2)' : '';
        btn.style.color = state.previewPaneOpen ? 'var(--success)' : '';
    }
}

function refreshPreviewPane() {
    const iframe = document.getElementById('preview-pane-iframe');
    if (!iframe) return;
    const proj = getProj();
    if (!proj) return;

    let htmlContent = proj.files.find(f => f.name.endsWith('.html'))?.content || '';
    if (!htmlContent) {
        iframe.srcdoc = `<html><body style="background:#111;color:#888;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;font-size:13px;">HTMLファイルがありません</body></html>`;
        return;
    }

    const cssContent = proj.files.find(f => f.name.endsWith('.css'))?.content || '';
    const jsFile = proj.files.find(f => f.name.endsWith('.js') || f.name.endsWith('.jsx') || f.name.endsWith('.ts') || f.name.endsWith('.tsx'));
    const jsContent = jsFile?.content || '';
    const isJsx = jsFile && (jsFile.name.endsWith('.jsx') || jsFile.name.endsWith('.tsx'));

    let headInjects = '';
    const tpl = proj.template || 'vanilla';
    if (tpl === 'tailwind' && !htmlContent.includes('cdn.tailwindcss.com')) {
        headInjects += '<script src="https://cdn.tailwindcss.com"></script>\n';
    } else if (tpl === 'react') {
        if (!htmlContent.includes('react.development.js')) {
            headInjects += '<script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>\n';
            headInjects += '<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>\n';
        }
        if (!htmlContent.includes('@babel/standalone')) {
            headInjects += '<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>\n';
        }
    } else if (tpl === 'vue' && !htmlContent.includes('vue.global.js')) {
        headInjects += '<script src="https://unpkg.com/vue@3/dist/vue.global.js"></script>\n';
    }

    if (headInjects) htmlContent = htmlContent.replace('</head>', `${headInjects}</head>`);

    // Remove local script refs that will 404
    htmlContent = htmlContent.replace(/<script[^>]*src=["'][^"']*["'][^>]*><\/script>/gi, '');

    if (cssContent && !htmlContent.includes('<style id="injected-css">')) {
        htmlContent = htmlContent.replace('</head>', `<style id="injected-css">\n${cssContent}\n</style></head>`);
    }
    if (jsContent && !htmlContent.includes('<script id="injected-js"')) {
        const scriptType = (tpl === 'react' || isJsx) ? 'text/babel' : 'text/javascript';
        htmlContent = htmlContent.replace('</body>', `<script id="injected-js" type="${scriptType}">\n${jsContent}\n</script></body>`);
    }

    const blob = new Blob([htmlContent], { type: 'text/html' });
    const oldUrl = iframe.src;
    iframe.src = URL.createObjectURL(blob);
    if (oldUrl && oldUrl.startsWith('blob:')) URL.revokeObjectURL(oldUrl);
}

// ===== PIPER AI: GITHUB PUSH =====
function initGitHub() {
    // Open GitHub push modal
    document.getElementById('github-push-btn')?.addEventListener('click', () => {
        openGitHubPushModal();
    });

    // Execute push
    document.getElementById('github-push-execute')?.addEventListener('click', () => {
        pushToGitHub();
    });

    document.getElementById('github-push-close')?.addEventListener('click', () => closeModal('github-push-modal'));
    document.getElementById('github-push-cancel')?.addEventListener('click', () => closeModal('github-push-modal'));

    // Save GitHub settings from settings modal
    document.getElementById('save-github-token-btn')?.addEventListener('click', saveGitHubSettings);
}

function openGitHubPushModal() {
    const proj = getProj();
    if (!proj) return;

    if (!state.github.token) {
        toast('設定 → GitHubタブでトークンを設定してください', 'warning', 4000);
        openSettings();
        // Switch to GitHub tab
        setTimeout(() => {
            document.querySelector('.modal-tab[data-tab="github"]')?.click();
        }, 100);
        return;
    }

    // Populate file list
    const fileList = document.getElementById('github-file-preview');
    if (fileList) {
        fileList.innerHTML = proj.files.map(f => `
            <div class="github-file-row">
                <span>${esc(f.name)}</span>
                <span class="github-file-badge mod">変更</span>
            </div>`).join('');
    }

    // Populate repo/branch fields in modal
    const repoInput = document.getElementById('github-push-repo');
    const branchInput = document.getElementById('github-push-branch');
    const msgInput = document.getElementById('github-push-message');
    if (repoInput) repoInput.value = state.github.repo || '';
    if (branchInput) branchInput.value = state.github.branch || 'main';
    if (msgInput) msgInput.value = `feat: update via Piper AI — ${new Date().toLocaleString('ja-JP')}`;

    openModal('github-push-modal');
}

async function pushToGitHub() {
    const proj = getProj();
    if (!proj) return;

    if (!state.github.token) {
        toast('GitHubトークンが設定されていません', 'error'); return;
    }

    const repoInput = document.getElementById('github-push-repo');
    const branchInput = document.getElementById('github-push-branch');
    const msgInput = document.getElementById('github-push-message');

    const repo = (repoInput?.value || state.github.repo || '').trim();
    const branch = (branchInput?.value || state.github.branch || 'main').trim();
    const commitMsg = (msgInput?.value || 'update via Piper AI').trim();

    if (!repo) { toast('リポジトリを指定してください (例: username/repo)', 'error'); return; }

    const executeBtn = document.getElementById('github-push-execute');
    if (executeBtn) { executeBtn.disabled = true; executeBtn.textContent = 'プッシュ中...'; }

    // Save current editor content
    if (state.monacoEditor && state.currentFile) {
        const f = proj.files.find(f => f.name === state.currentFile);
        if (f) f.content = state.monacoEditor.getValue();
    }

    const token = state.github.token;
    const headers = {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
    };

    let successCount = 0;
    let failCount = 0;

    for (const file of proj.files) {
        const path = file.name;
        const content = btoa(unescape(encodeURIComponent(file.content || '')));
        const url = `https://api.github.com/repos/${repo}/contents/${path}`;

        try {
            // Check if file exists to get its SHA
            let sha = null;
            const getResp = await fetch(url + `?ref=${branch}`, { headers });
            if (getResp.ok) {
                const existing = await getResp.json();
                sha = existing.sha;
            }

            const body = { message: commitMsg, content, branch };
            if (sha) body.sha = sha;

            const putResp = await fetch(url, {
                method: 'PUT',
                headers,
                body: JSON.stringify(body),
            });

            if (putResp.ok) {
                successCount++;
            } else {
                const err = await putResp.json();
                console.error(`GitHub push failed for ${path}:`, err);
                failCount++;
            }
        } catch (e) {
            console.error(`GitHub push error for ${path}:`, e);
            failCount++;
        }
    }

    if (executeBtn) { executeBtn.disabled = false; executeBtn.textContent = 'プッシュ実行'; }
    closeModal('github-push-modal');

    if (failCount === 0) {
        toast(`GitHub プッシュ完了 — ${successCount}ファイル`, 'success', 4000);
        appendSystemMsg(`✓ GitHubプッシュ完了: ${repo} (${successCount}ファイル)`);
    } else {
        toast(`プッシュ: ${successCount}成功, ${failCount}失敗`, 'warning', 5000);
    }
}

async function saveGitHubSettings() {
    const tokenInput = document.getElementById('github-token-input');
    const userInput = document.getElementById('github-username-input');
    const repoInput = document.getElementById('github-repo-input');
    const branchInput = document.getElementById('github-branch-input');

    if (tokenInput && tokenInput.value && !tokenInput.value.includes('•')) {
        state.github.token = tokenInput.value.trim();
        await idbSet('github_token', state.github.token);
    }
    if (userInput) state.github.username = userInput.value.trim();
    if (repoInput) state.github.repo = repoInput.value.trim();
    if (branchInput) state.github.branch = branchInput.value.trim() || 'main';

    await idbSet('github_settings', {
        username: state.github.username,
        repo: state.github.repo,
        branch: state.github.branch,
    });

    toast('GitHub設定を保存しました');
}

// ===== CLASSIC PREVIEW MODAL (fallback) =====
document.getElementById('preview-btn')?.addEventListener('click', () => {
    // If preview pane exists, use it; otherwise fall back to modal
    const pane = document.getElementById('preview-pane');
    if (pane) {
        togglePreviewPane();
    } else {
        const proj = getProj();
        if (!proj) return;
        const htmlFile = proj.files.find(f => f.name.endsWith('.html'));
        if (!htmlFile) { toast('プレビューにはHTMLファイルが必要です', 'warning'); return; }
        openModal('preview-modal');
        refreshPreviewModal();
    }
});

document.getElementById('preview-close')?.addEventListener('click', () => closeModal('preview-modal'));
document.getElementById('preview-refresh')?.addEventListener('click', refreshPreviewModal);

function refreshPreviewModal() {
    const iframe = document.getElementById('preview-iframe');
    if (!iframe) return;
    const proj = getProj();
    if (!proj) return;
    let htmlContent = proj.files.find(f => f.name.endsWith('.html'))?.content || '';
    const cssContent = proj.files.find(f => f.name.endsWith('.css'))?.content || '';
    const jsFile = proj.files.find(f => f.name.endsWith('.js') || f.name.endsWith('.jsx'));
    const jsContent = jsFile?.content || '';
    if (cssContent) htmlContent = htmlContent.replace('</head>', `<style>\n${cssContent}\n</style></head>`);
    htmlContent = htmlContent.replace(/<script[^>]*src=["'][^"']*["'][^>]*><\/script>/gi, '');
    if (jsContent) htmlContent = htmlContent.replace('</body>', `<script>\n${jsContent}\n</script></body>`);
    const blob = new Blob([htmlContent], { type: 'text/html' });
    iframe.src = URL.createObjectURL(blob);
}

// ===== TOS AND TRANSPARENCY REPORT =====
document.querySelectorAll('.tos-link').forEach(el => el.addEventListener('click', (e) => {
    e.preventDefault();
    const content = document.getElementById('tos-content');
    if (content) content.innerHTML = '<h3>Piper AI 利用規約</h3><p>本サービスはAIコード生成ツールです。生成されたコードの利用はユーザーの責任において行ってください。</p>';
    openModal('tos-modal');
}));
document.getElementById('tos-close')?.addEventListener('click', () => closeModal('tos-modal'));

document.querySelectorAll('.transparency-link').forEach(el => el.addEventListener('click', (e) => {
    e.preventDefault();
    const content = document.getElementById('transparency-content');
    if (content) content.innerHTML = `<h3>透明性レポート</h3>
<ul>
<li>データの利用: 生成されたコードやチャット履歴は、モデルの学習には使用されません。</li>
<li>暗号化: ユーザーのAPIキーはブラウザ内でローカルに暗号化 (AES-GCM) されて保存され、外部サーバーには送信されません。</li>
<li>送信先: 指定されたLLMプロバイダー (OpenAI, Groq等) のAPIエンドポイントへのみ直接送信を行います。</li>
</ul>`;
    openModal('transparency-modal');
}));
document.getElementById('transparency-close')?.addEventListener('click', () => closeModal('transparency-modal'));

// ===== MONACO ENHANCEMENTS =====
function enhanceMonaco() {
    if (typeof monaco === 'undefined') { setTimeout(enhanceMonaco, 500); return; }

    monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
        noSemanticValidation: false, noSyntaxValidation: false
    });
    monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
        target: monaco.languages.typescript.ScriptTarget.ES2020,
        allowNonTsExtensions: true
    });

    monaco.languages.registerCompletionItemProvider('javascript', {
        provideCompletionItems: function(model, position) {
            const word = model.getWordUntilPosition(position);
            const range = {
                startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
                startColumn: word.startColumn, endColumn: word.endColumn
            };
            return { suggestions: [
                { label: 'clog', kind: monaco.languages.CompletionItemKind.Snippet,
                  insertText: 'console.log($1);', insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                  documentation: 'Log to console', range },
                { label: 'fetch', kind: monaco.languages.CompletionItemKind.Snippet,
                  insertText: "fetch('$1')\n\t.then(res => res.json())\n\t.then(data => {\n\t\t$2\n\t});",
                  insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                  documentation: 'Fetch API', range },
            ]};
        }
    });
}
enhanceMonaco();

// ===== ERROR LOG COLLECTION =====
state.errorLogs = [];
const MAX_LOGS = 100;
function logError(errStr) {
    state.errorLogs.push({ time: new Date().toISOString(), error: errStr });
    if (state.errorLogs.length > MAX_LOGS) state.errorLogs.shift();
}
window.addEventListener('error', e => { logError(`[Window Error] ${e.message} at ${e.filename}:${e.lineno}:${e.colno}`); });
window.addEventListener('unhandledrejection', e => { logError(`[Unhandled Rejection] ${e.reason}`); });
const origConsoleError = console.error;
console.error = function(...args) { logError(`[Console Error] ${args.join(' ')}`); origConsoleError.apply(console, args); };

document.getElementById('export-logs-btn')?.addEventListener('click', () => {
    if (state.errorLogs.length === 0) { toast('エラーログはありません', 'success'); return; }
    const blob = new Blob([JSON.stringify(state.errorLogs, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `piper_ai_logs_${Date.now()}.json`;
    a.click(); URL.revokeObjectURL(a.href);
    toast('エラーログをエクスポートしました');
});

// ===== INIT =====
async function init() {
    await load();
    initAutoBackup();
    applyTheme(state.theme);
    renderTemplates();
    renderProjects();
    updateBadge();
    updateSendBtn();
    initResizer();
    initShortcuts();
    initModalTabs();
    initImageAttachments();
    initGitHub();

    await initMonaco();

    // Auto-iter slider
    const slider = document.getElementById('auto-iter-slider');
    const display = document.getElementById('auto-iter-display');
    if (slider && display) {
        slider.addEventListener('input', () => { display.textContent = slider.value; });
    }

    // Home
    document.getElementById('new-project-btn')?.addEventListener('click', () => {
        document.getElementById('project-name-input').value = '';
        openModal('new-project-modal');
    });
    document.getElementById('settings-btn-home')?.addEventListener('click', openSettings);
    document.getElementById('theme-btn-home')?.addEventListener('click', toggleTheme);
    document.getElementById('theme-btn-editor')?.addEventListener('click', toggleTheme);
    document.getElementById('import-project-btn')?.addEventListener('click', () => document.getElementById('import-file-input').click());
    document.getElementById('import-file-input')?.addEventListener('change', e => { if (e.target.files[0]) importProject(e.target.files[0]); e.target.value = ''; });
    document.getElementById('project-search')?.addEventListener('input', e => renderProjects(e.target.value));

    // New Project
    document.getElementById('new-project-close')?.addEventListener('click', () => closeModal('new-project-modal'));
    document.getElementById('new-project-cancel')?.addEventListener('click', () => closeModal('new-project-modal'));
    document.getElementById('new-project-create')?.addEventListener('click', () => {
        const name = document.getElementById('project-name-input').value.trim();
        if (!name) return;
        const template = document.getElementById('project-template-select')?.value || 'vanilla';
        let initialFiles = [];
        if (template === 'vanilla' || template === 'tailwind') {
            initialFiles = [
                { name: 'index.html', content: `<!DOCTYPE html>\n<html lang="ja">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>${name}</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello ${name}</h1>\n  <script src="app.js"><\/script>\n</body>\n</html>` },
                { name: 'style.css', content: 'body {\n  font-family: sans-serif;\n  padding: 2rem;\n}' },
                { name: 'app.js', content: 'console.log("Hello World");' }
            ];
        } else if (template === 'react') {
            initialFiles = [
                { name: 'App.tsx', content: 'import { useState } from "react"\n\nfunction App() {\n  const [count, setCount] = useState(0)\n  return (\n    <div>\n      <h1>Hello React</h1>\n      <button onClick={() => setCount(c => c + 1)}>Count: {count}</button>\n    </div>\n  )\n}\n\nexport default App' },
                { name: 'main.tsx', content: 'import { StrictMode } from "react"\nimport { createRoot } from "react-dom/client"\nimport App from "./App"\n\ncreateRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>)' },
                { name: 'style.css', content: 'body {\n  font-family: sans-serif;\n  padding: 2rem;\n}' }
            ];
        } else {
            initialFiles = [{ name: 'main.py', content: '' }];
        }
        const proj = { id: genId(), name, template, createdAt: Date.now(), files: initialFiles, chatHistory: [] };
        state.projects.unshift(proj); save(); closeModal('new-project-modal'); renderProjects(); openProject(proj.id);
    });
    document.getElementById('project-name-input')?.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('new-project-create').click(); });

    // Editor
    document.getElementById('home-btn')?.addEventListener('click', () => {
        if (state.monacoEditor && state.currentFile) {
            const proj = getProj();
            if (proj) { const f = proj.files.find(f=>f.name===state.currentFile); if(f) f.content=state.monacoEditor.getValue(); save(); }
        }
        showScreen('home-screen'); renderProjects();
    });
    document.getElementById('settings-btn-editor')?.addEventListener('click', openSettings);
    document.getElementById('send-btn')?.addEventListener('click', sendMessage);
    document.getElementById('copy-code-btn')?.addEventListener('click', copyCode);
    document.getElementById('download-file-btn')?.addEventListener('click', () => { if(state.currentFile) downloadFile(state.currentFile); });
    document.getElementById('diff-toggle-btn')?.addEventListener('click', toggleDiff);
    document.getElementById('zip-download-btn')?.addEventListener('click', downloadProjectZip);
    document.getElementById('export-project-btn')?.addEventListener('click', exportProject);
    document.getElementById('terminal-close')?.addEventListener('click', () => document.getElementById('terminal-panel').classList.remove('visible'));

    // Preview pane close/refresh
    document.getElementById('preview-pane-close')?.addEventListener('click', () => {
        state.previewPaneOpen = true;
        togglePreviewPane(); // will flip to false
    });
    document.getElementById('preview-pane-refresh')?.addEventListener('click', refreshPreviewPane);

    // Chat search
    document.getElementById('chat-search-btn')?.addEventListener('click', () => {
        const bar = document.getElementById('chat-search-bar');
        bar.classList.toggle('hidden');
        if (!bar.classList.contains('hidden')) document.getElementById('chat-search-input').focus();
    });
    document.getElementById('chat-search-close')?.addEventListener('click', () => {
        document.getElementById('chat-search-bar').classList.add('hidden');
        searchChat('');
    });
    document.getElementById('chat-search-input')?.addEventListener('input', e => searchChat(e.target.value));

    // Revert last AI change
    document.getElementById('revert-last-btn')?.addEventListener('click', () => {
        const proj = getProj();
        if (!proj) return;
        const snap = state.lastApplySnapshot;
        if (!snap || snap.projectId !== proj.id) { toast('元に戻せる変更がありません', 'warning'); return; }
        proj.files = JSON.parse(JSON.stringify(snap.files));
        state.lastApplySnapshot = null;
        save(); renderTabs();
        if (proj.files.length > 0) switchFile(proj.files[0].name); else showEmptyState();
        generateTerminalCommands();
        toast('直前のAI変更を元に戻しました', 'warning');
    });

    // Clear chat
    document.getElementById('clear-chat-btn')?.addEventListener('click', () => {
        const proj = getProj();
        if (!proj) return;
        proj.chatHistory = []; save();
        const chatEl = document.getElementById('chat-messages');
        chatEl.innerHTML = `<div class="welcome-message"><div class="welcome-icon"><svg class="icon icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg></div><p class="welcome-text">作りたいものを教えてください</p><p class="welcome-hint">AIがコードを生成・改善します</p></div>`;
        toast('チャット履歴をクリアしました', 'warning');
    });

    // Auto mode
    document.getElementById('auto-mode-btn')?.addEventListener('click', openAutoModeModal);
    document.getElementById('auto-mode-close')?.addEventListener('click', () => closeModal('auto-mode-modal'));
    document.getElementById('auto-mode-cancel')?.addEventListener('click', () => closeModal('auto-mode-modal'));
    document.getElementById('auto-mode-start')?.addEventListener('click', startAutoMode);
    document.getElementById('auto-mode-stop-btn')?.addEventListener('click', stopAutoMode);

    // Max mode
    document.getElementById('max-mode-btn')?.addEventListener('click', toggleMaxMode);
    applyMaxModeUI();

    // Auto optimize
    document.getElementById('auto-optimize-btn')?.addEventListener('click', autoOptimize);

    // Multi-agent modal
    document.getElementById('multi-agent-btn')?.addEventListener('click', () => openModal('multi-agent-modal'));
    document.getElementById('multi-agent-close')?.addEventListener('click', () => closeModal('multi-agent-modal'));
    document.getElementById('multi-agent-cancel')?.addEventListener('click', () => closeModal('multi-agent-modal'));
    document.getElementById('multi-agent-start')?.addEventListener('click', () => {
        closeModal('multi-agent-modal');
        const task = document.getElementById('multi-agent-task-input')?.value.trim() || '';
        if (typeof runMultiAgentMode === 'function') {
            runMultiAgentMode(task);
        } else {
            toast('agents.js が読み込まれていません', 'error');
        }
    });

    // Autofix modal
    document.getElementById('autofix-btn')?.addEventListener('click', () => openModal('autofix-modal'));
    document.getElementById('autofix-close')?.addEventListener('click', () => closeModal('autofix-modal'));
    document.getElementById('autofix-cancel')?.addEventListener('click', () => closeModal('autofix-modal'));
    document.getElementById('autofix-start-btn')?.addEventListener('click', () => {
        const maxLoops = parseInt(document.getElementById('autofix-loops-input')?.value) || 3;
        const focus = document.getElementById('autofix-focus-input')?.value.trim() || '';
        closeModal('autofix-modal');
        if (typeof runAutoFixLoop === 'function') {
            runAutoFixLoop(maxLoops, focus);
        } else {
            toast('agents.js が読み込まれていません', 'error');
        }
    });

    // Add File
    document.getElementById('add-tab-btn')?.addEventListener('click', () => { document.getElementById('add-file-input').value = ''; openModal('add-file-modal'); });
    document.getElementById('add-file-close')?.addEventListener('click', () => closeModal('add-file-modal'));
    document.getElementById('add-file-cancel')?.addEventListener('click', () => closeModal('add-file-modal'));
    document.getElementById('add-file-create')?.addEventListener('click', () => { const n = document.getElementById('add-file-input').value.trim(); if(n){addFile(n);closeModal('add-file-modal');} });
    document.getElementById('add-file-input')?.addEventListener('keydown', e => { if(e.key==='Enter') document.getElementById('add-file-create').click(); });

    // Cleanup Tabs
    document.getElementById('cleanup-tabs-btn')?.addEventListener('click', openCleanupModal);
    document.getElementById('cleanup-close')?.addEventListener('click', () => closeModal('cleanup-modal'));
    document.getElementById('cleanup-cancel')?.addEventListener('click', () => closeModal('cleanup-modal'));
    document.getElementById('cleanup-delete-selected')?.addEventListener('click', executeCleanup);

    // Rename File
    document.getElementById('rename-file-close')?.addEventListener('click', () => closeModal('rename-file-modal'));
    document.getElementById('rename-file-cancel')?.addEventListener('click', () => closeModal('rename-file-modal'));
    document.getElementById('rename-file-save')?.addEventListener('click', () => {
        const newName = document.getElementById('rename-file-input').value.trim();
        if (newName && state.deleteTarget) { renameFile(state.deleteTarget.filename, newName); state.deleteTarget = null; closeModal('rename-file-modal'); }
    });
    document.getElementById('rename-file-input')?.addEventListener('keydown', e => { if(e.key==='Enter') document.getElementById('rename-file-save').click(); });

    // Delete Confirm
    document.getElementById('delete-confirm-close')?.addEventListener('click', () => closeModal('delete-confirm-modal'));
    document.getElementById('delete-confirm-cancel')?.addEventListener('click', () => closeModal('delete-confirm-modal'));
    document.getElementById('delete-confirm-ok')?.addEventListener('click', () => { executeDelete(); closeModal('delete-confirm-modal'); });

    // Settings
    document.getElementById('settings-close')?.addEventListener('click', () => closeModal('settings-modal'));
    document.getElementById('settings-cancel')?.addEventListener('click', () => closeModal('settings-modal'));
    document.getElementById('settings-save')?.addEventListener('click', saveSettings);
    document.getElementById('usage-reset-btn')?.addEventListener('click', async () => {
        let usage = await idbGet('usage');
        if (!usage) usage = {};
        usage[todayKey()] = { prompt: 0, completion: 0, requests: 0 };
        await idbSet('usage', usage);
        await renderUsageTab();
        toast('本日の使用量をリセットしました');
    });
    document.getElementById('add-api-key-btn')?.addEventListener('click', () => {
        state.apiKeys.push({ id: genId(), name: '', baseUrl: '', key: '' });
        renderApiKeysList(); renderProviderSelect();
    });
    document.getElementById('reset-prompt-btn')?.addEventListener('click', () => {
        document.getElementById('custom-prompt-input').value = '';
        toast('システムプロンプトをデフォルトに戻しました');
    });

    // Preset buttons
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const url = btn.dataset.url;
            const model = btn.dataset.model;
            let key = state.apiKeys.find(k => k.baseUrl === url);
            if (!key) {
                key = { id: genId(), name: new URL(url).hostname.split('.')[1] || url, baseUrl: url, key: '' };
                state.apiKeys.push(key);
            }
            state.activeProvider = key.id;
            state.activeModel = model;
            renderApiKeysList();
            renderProviderSelect();
            document.querySelector('.modal-tab[data-tab="ai"]')?.click();
            toast(`${model} を選択しました。APIキーを入力してください`);
        });
    });

    // Active model input sync
    const modelInput = document.getElementById('active-model-input');
    if (modelInput) modelInput.value = state.activeModel || '';
    const provSel = document.getElementById('active-provider-select');
    if (provSel) provSel.addEventListener('change', () => {
        state.activeProvider = provSel.value || null;
    });

    // Notification
    document.getElementById('notification-close')?.addEventListener('click', hideNotif);
    document.getElementById('notification-dismiss-btn')?.addEventListener('click', hideNotif);
    document.getElementById('notification-delete-btn')?.addEventListener('click', () => {
        if (state.pendingApiKeyId) {
            state.apiKeys = state.apiKeys.filter(k => k.id !== state.pendingApiKeyId);
            if (state.activeProvider === state.pendingApiKeyId) { state.activeProvider = null; state.activeModel = ''; }
            save(); updateBadge(); updateSendBtn();
            toast('APIキーを削除しました', 'warning');
        }
        hideNotif();
    });

    // Close modals on overlay click
    document.querySelectorAll('.modal-overlay').forEach(o => {
        o.addEventListener('click', e => { if (e.target === o) o.classList.add('hidden'); });
    });
}

document.addEventListener('DOMContentLoaded', init);
