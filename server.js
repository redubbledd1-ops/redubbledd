const http = require('http');
const fs = require('fs');
const path = require('path');

// Alle pagina-content staat in content/ map, één file per pagina in de vorm:
//   window.pageContent['<pageName>'] = `<html>`;
// Dit formaat is leesbaar op disk, en werkt ook als statische <script>-fallback
// als de Node-server niet draait.
const CONTENT_DIR = path.join(__dirname, 'content');
const LEGACY_DATA_FILE = path.join(__dirname, 'data.json');
const LEGACY_DATA_FILE_IN_CONTENT = path.join(CONTENT_DIR, 'data.json');

// Veilige filename: voorkom path-traversal
const sanitizePageName = (name) => {
    if (typeof name !== 'string') return null;
    if (!/^[a-zA-Z0-9_\-]+$/.test(name)) return null;
    return name;
};

const pageFilePath = (pageName) => path.join(CONTENT_DIR, `${pageName}.js`);

// Parse een content/*.js file en return de HTML uit de template literal.
const parsePageFile = (filePath) => {
    try {
        const src = fs.readFileSync(filePath, 'utf8');
        // Match: window.pageContent['name'] = `...`;
        // Gebruik een greedy + non-greedy hybride om gebalanceerd te blokken
        // (backticks binnen de content worden geescaped als \`).
        const m = src.match(/window\.pageContent\s*\[\s*['"]([^'"]+)['"]\s*\]\s*=\s*`([\s\S]*)`\s*;?\s*$/);
        if (!m) return null;
        // Unescape \` naar ` en \${ naar ${
        const html = m[2]
            .replace(/\\`/g, '`')
            .replace(/\\\$\{/g, '${')
            .replace(/\\\\/g, '\\');
        return { page: m[1], html };
    } catch {
        return null;
    }
};

// Versie-stempel van een pagina: wijzigingstijd + grootte. Genoeg om te zien
// of iemand anders de pagina heeft aangepast sinds de editor hem laadde.
const pageVersion = (pageName) => {
    const safe = sanitizePageName(pageName);
    if (!safe) return null;
    try {
        const st = fs.statSync(pageFilePath(safe));
        return `${st.mtimeMs}-${st.size}`;
    } catch {
        return null; // bestaat nog niet
    }
};

// Roterende backups van pagina-content, zodat een verkeerde editor-save
// altijd terug te draaien is naar een eerdere versie.
const PAGE_BACKUP_DIR = path.join(CONTENT_DIR, '.backups', 'pages');
const PAGE_BACKUP_KEEP = 20;

const backupPageFile = (pageName) => {
    try {
        const src = pageFilePath(pageName);
        if (!fs.existsSync(src)) return;
        const dir = path.join(PAGE_BACKUP_DIR, pageName);
        fs.mkdirSync(dir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.copyFileSync(src, path.join(dir, `${stamp}.js`));
        const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort().reverse();
        for (const stale of files.slice(PAGE_BACKUP_KEEP)) {
            try { fs.unlinkSync(path.join(dir, stale)); } catch {}
        }
    } catch (e) {
        console.warn(`backupPageFile failed for ${pageName}:`, e.message);
    }
};

// Schrijf één pagina-file met geescapete HTML.
const writePageFile = (pageName, html) => {
    try { fs.mkdirSync(CONTENT_DIR, { recursive: true }); } catch {}
    backupPageFile(pageName);
    const safe = String(html || '')
        .replace(/\\/g, '\\\\')
        .replace(/`/g, '\\`')
        .replace(/\$\{/g, '\\${');
    const content =
        `window.pageContent = window.pageContent || {};\n\n` +
        `window.pageContent['${pageName}'] = \`\n${safe}\n\`;\n`;
    fs.writeFileSync(pageFilePath(pageName), content);
};

// Lees ALLE pagina-content: primair uit content/*.js, met legacy fallback
// naar data.json (in content/ én in root).
const readData = () => {
    const data = {};

    // 1. content/*.js — bron van waarheid
    try {
        if (fs.existsSync(CONTENT_DIR)) {
            const files = fs.readdirSync(CONTENT_DIR).filter(f => f.endsWith('.js'));
            for (const file of files) {
                const parsed = parsePageFile(path.join(CONTENT_DIR, file));
                if (parsed && parsed.page) {
                    data[parsed.page] = parsed.html;
                }
            }
        }
    } catch (e) {
        console.warn('readData: content/ scan failed:', e.message);
    }

    // 2. Legacy: content/data.json (als oude versie dit gebruikte)
    try {
        const legacy = JSON.parse(fs.readFileSync(LEGACY_DATA_FILE_IN_CONTENT, 'utf8'));
        for (const [k, v] of Object.entries(legacy)) {
            if (!(k in data)) data[k] = v;
        }
    } catch {}

    // 3. Legacy: data.json in backend-root (oudste format)
    try {
        const legacy = JSON.parse(fs.readFileSync(LEGACY_DATA_FILE, 'utf8'));
        for (const [k, v] of Object.entries(legacy)) {
            if (!(k in data)) data[k] = v;
        }
    } catch {}

    return data;
};

// Schrijf één pagina. De andere pagina-files blijven onaangeroerd — zo kan
// je via bestandsbeheer de content direct aanpassen zonder dat de editor
// je wijzigingen later overschrijft.
const writeData = (pageName, html) => {
    const safe = sanitizePageName(pageName);
    if (!safe) throw new Error(`Invalid page name: ${pageName}`);
    writePageFile(safe, html);
};

// Bij startup: migreer legacy data.json (root of content/) naar per-page files
// als die nog niet bestaan. Hierna wordt de legacy file verwijderd.
const migrateLegacyData = () => {
    let migrated = 0;
    const migrateFrom = (filePath) => {
        if (!fs.existsSync(filePath)) return;
        try {
            const legacy = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            for (const [page, html] of Object.entries(legacy)) {
                const safe = sanitizePageName(page);
                if (!safe) continue;
                const target = pageFilePath(safe);
                if (!fs.existsSync(target)) {
                    writePageFile(safe, html);
                    migrated++;
                }
            }
            fs.unlinkSync(filePath);
            console.log(`🗑  Removed legacy file: ${filePath}`);
        } catch (e) {
            console.warn(`migrateLegacyData: failed for ${filePath}:`, e.message);
        }
    };
    migrateFrom(LEGACY_DATA_FILE);
    migrateFrom(LEGACY_DATA_FILE_IN_CONTENT);
    if (migrated > 0) {
        console.log(`✅ Migrated ${migrated} pages from legacy data.json to content/*.js`);
    }
};

// Verwijder een pagina-file (gebruikt bij rename)
const deletePageFile = (pageName) => {
    const safe = sanitizePageName(pageName);
    if (!safe) return;
    const file = pageFilePath(safe);
    try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (e) {
        console.warn(`deletePageFile failed for ${pageName}:`, e.message);
    }
};

const stripGjsWrapperMinHeight = (html) => {
    if (typeof html !== 'string') return html;
    return html.replace(
        /(\[data-gjs-type=["']wrapper["']\][^{]*\{[^}]*)min-height\s*:\s*100(?:vh|svh)\s*;?\s*/g,
        '$1'
    );
};

// menu.json staat in de content/ map zodat deploys die de backend-root
// overschrijven deze file niet weggooien.
const MENU_FILE = path.join(__dirname, 'content', 'menu.json');
const LEGACY_MENU_FILE = path.join(__dirname, 'menu.json');

const readMenu = () => {
    // Probeer nieuwe locatie eerst
    try {
        return JSON.parse(fs.readFileSync(MENU_FILE, 'utf8'));
    } catch {}
    // Legacy fallback: oude menu.json in backend-root (wordt bij eerstvolgende
    // save automatisch gemigreerd naar content/menu.json)
    try {
        const legacy = JSON.parse(fs.readFileSync(LEGACY_MENU_FILE, 'utf8'));
        console.log('ℹ️  Migrating legacy menu.json from backend root to content/');
        return legacy;
    } catch {}
    return null;
};

// Verzamel alle ids uit een menu-tree (parents + children)
const collectMenuIds = (tree) => {
    const ids = new Set();
    if (!Array.isArray(tree)) return ids;
    for (const node of tree) {
        if (node && typeof node.id === 'string') ids.add(node.id);
        if (node && Array.isArray(node.children)) {
            for (const c of node.children) {
                if (c && typeof c.id === 'string') ids.add(c.id);
            }
        }
    }
    return ids;
};

// Valideer de vorm van een menu-tree. Gooit bij ongeldige input.
const validateMenuTree = (tree) => {
    if (!Array.isArray(tree)) throw new Error('menu must be an array');
    if (tree.length === 0) throw new Error('menu must not be empty');
    for (const node of tree) {
        if (!node || typeof node !== 'object') throw new Error('menu item must be an object');
        if (!sanitizePageName(node.id)) throw new Error(`invalid menu id: ${node && node.id}`);
        if (typeof node.title !== 'string') throw new Error(`missing title for: ${node.id}`);
        if (node.children !== undefined && !Array.isArray(node.children)) {
            throw new Error(`children must be an array for: ${node.id}`);
        }
        for (const c of node.children || []) {
            if (!c || !sanitizePageName(c.id)) throw new Error(`invalid child id under ${node.id}`);
            if (typeof c.title !== 'string') throw new Error(`missing title for child of ${node.id}`);
        }
    }
    return true;
};

// Roterende backups van menu.json, zodat een foute save altijd terugdraaibaar is.
const MENU_BACKUP_DIR = path.join(CONTENT_DIR, '.backups', 'menu');
const MENU_BACKUP_KEEP = 30;

const backupMenu = () => {
    try {
        if (!fs.existsSync(MENU_FILE)) return;
        fs.mkdirSync(MENU_BACKUP_DIR, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.copyFileSync(MENU_FILE, path.join(MENU_BACKUP_DIR, `menu-${stamp}.json`));
        // Oude backups opruimen (nieuwste MENU_BACKUP_KEEP behouden)
        const files = fs.readdirSync(MENU_BACKUP_DIR)
            .filter(f => f.startsWith('menu-') && f.endsWith('.json'))
            .sort()
            .reverse();
        for (const stale of files.slice(MENU_BACKUP_KEEP)) {
            try { fs.unlinkSync(path.join(MENU_BACKUP_DIR, stale)); } catch {}
        }
    } catch (e) {
        console.warn('backupMenu failed:', e.message);
    }
};

const writeMenu = (menuTree, { allowRemovals = false } = {}) => {
    validateMenuTree(menuTree);

    // Data-loss guard: weiger een save die bestaande menu-items laat verdwijnen,
    // tenzij de client expliciet aangeeft dat het een bewuste verwijdering is.
    // Dit is precies het scenario waarbij de editor terugviel op een default-tree
    // en die vervolgens over het echte menu heen schreef.
    const current = readMenu();
    if (Array.isArray(current) && current.length > 0) {
        const before = collectMenuIds(current);
        const after = collectMenuIds(menuTree);
        const removed = [...before].filter(id => !after.has(id));
        if (removed.length > 0 && !allowRemovals) {
            const err = new Error(
                `Save geweigerd: dit zou ${removed.length} menu-item(s) verwijderen ` +
                `(${removed.join(', ')}). Stuur allowRemovals:true als dit bedoeld is.`
            );
            err.code = 'MENU_WOULD_LOSE_ITEMS';
            err.removed = removed;
            throw err;
        }
    }

    // Zorg dat content/ map bestaat (mocht die in een schone deploy ontbreken)
    const dir = path.dirname(MENU_FILE);
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    backupMenu();
    // Atomair schrijven: eerst temp, dan rename. Voorkomt een half-geschreven
    // menu.json als het proces midden in de write sneuvelt.
    const tmp = `${MENU_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(menuTree, null, 2));
    fs.renameSync(tmp, MENU_FILE);
    // Ruim legacy file op zodat hij niet stil blijft staan
    try {
        if (fs.existsSync(LEGACY_MENU_FILE)) {
            fs.unlinkSync(LEGACY_MENU_FILE);
            console.log('🗑  Removed legacy menu.json from backend root');
        }
    } catch {}
};

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

const collectImageFiles = (dir, base = '') => {
    const results = [];
    try {
        const items = fs.readdirSync(dir);
        for (const item of items) {
            if (item === 'desktop.ini') continue;
            const full = path.join(dir, item);
            const rel = base ? `${base}/${item}` : item;
            try {
                if (fs.statSync(full).isDirectory()) {
                    results.push(...collectImageFiles(full, rel));
                } else if (/\.(png|jpg|jpeg|gif|webp|svg)$/i.test(item)) {
                    results.push(rel);
                }
            } catch {}
        }
    } catch {}
    return results;
};

const collectSwfFiles = (dir, base = '') => {
    const results = [];
    try {
        const items = fs.readdirSync(dir);
        for (const item of items) {
            const full = path.join(dir, item);
            const rel = base ? `${base}/${item}` : item;
            try {
                if (fs.statSync(full).isDirectory()) {
                    results.push(...collectSwfFiles(full, rel));
                } else if (/\.swf$/i.test(item)) {
                    results.push(rel);
                }
            } catch {}
        }
    } catch {}
    return results;
};

// ── Authenticatie ────────────────────────────────────────────────────────────
// Login gebeurt op de server. Gebruikersnaam + wachtwoord-hash staan NIET in
// de code maar in .admin-auth (aanmaken met: node set-password.js) of in de
// omgevingsvariabelen ADMIN_USER en ADMIN_PASS_HASH. Zonder een van beide is
// inloggen uitgeschakeld en blijven alle schrijf-endpoints dicht.
const crypto = require('crypto');
const AUTH_FILE = path.join(__dirname, '.admin-auth');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessions = new Map(); // token → verlooptijd (ms)
const loginFails = new Map(); // ip → { count, until }

const loadAuthConfig = () => {
    if (process.env.ADMIN_USER && process.env.ADMIN_PASS_HASH) {
        return { user: process.env.ADMIN_USER, hash: process.env.ADMIN_PASS_HASH };
    }
    try {
        const cfg = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
        if (cfg && cfg.user && cfg.hash) return cfg;
    } catch {}
    return null;
};

// Hash-formaat: scrypt$<salt hex>$<hash hex>
const verifyPassword = (password, stored) => {
    const parts = String(stored).split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length);
    return crypto.timingSafeEqual(actual, expected);
};

const safeEqual = (a, b) => {
    const ha = crypto.createHash('sha256').update(String(a)).digest();
    const hb = crypto.createHash('sha256').update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
};

const clientIp = (req) => {
    const peer = req.socket.remoteAddress || '';
    const viaProxy = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
    return (viaProxy && req.headers['x-real-ip']) || peer;
};

const parseCookies = (req) => {
    const out = {};
    String(req.headers.cookie || '').split(';').forEach(p => {
        const i = p.indexOf('=');
        if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
    });
    return out;
};

const isAuthed = (req) => {
    const token = parseCookies(req).sid;
    if (!token) return false;
    const exp = sessions.get(token);
    if (!exp) return false;
    if (exp < Date.now()) { sessions.delete(token); return false; }
    return true;
};

const sessionCookie = (req, token, maxAgeSec) => {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${secure}`;
};

const sendJSON = (res, status, obj, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(obj));
};

// Alles wat de site kan wijzigen of intern bloot legt vereist een sessie.
const PROTECTED_API = ['/api/save', '/api/rename-page', '/api/save-menu',
                       '/api/history', '/api/restore', '/api/files'];
const MAX_BODY_BYTES = 20 * 1024 * 1024;

// Bestanden die nooit via de statische server mogen: broncode van de server,
// config, notities, secrets, dotfiles.
const BLOCKED_STATIC = /(^|\/)(\.[^/]*|server\.js|server\.py|set-password\.js|package(-lock)?\.json|nginx-backend\.conf)$|\.(md|txt|swp|py|conf|zip|log)$/i;

const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const pathname = (req.url || '').split(/[?#]/)[0];

    // LOGIN / LOGOUT / SESSION
    if (pathname === '/api/session' && req.method === 'GET') {
        return sendJSON(res, 200, { loggedIn: isAuthed(req) });
    }

    if (pathname === '/api/logout' && req.method === 'POST') {
        const token = parseCookies(req).sid;
        if (token) sessions.delete(token);
        return sendJSON(res, 200, { success: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }

    if (pathname === '/api/login' && req.method === 'POST') {
        const origin = req.headers.origin;
        if (origin) {
            let ok = false;
            try { ok = new URL(origin).host === req.headers.host; } catch {}
            if (!ok) return sendJSON(res, 403, { error: 'Forbidden' });
        }
        const ip = clientIp(req);
        const fail = loginFails.get(ip);
        if (fail && fail.until > Date.now()) {
            return sendJSON(res, 429, { error: 'Te veel pogingen. Probeer het later opnieuw.' });
        }
        let body = '';
        req.on('data', chunk => {
            body += chunk.toString();
            if (body.length > 4096) req.destroy();
        });
        req.on('end', () => {
            const cfg = loadAuthConfig();
            if (!cfg) return sendJSON(res, 503, { error: 'Login is niet ingesteld op de server.' });
            let user = '', pass = '';
            try { ({ user = '', pass = '' } = JSON.parse(body)); } catch {}
            // Beide controles altijd uitvoeren, zodat timing niets verraadt.
            const userOk = safeEqual(user, cfg.user);
            let passOk = false;
            try { passOk = verifyPassword(pass, cfg.hash); } catch {}
            if (userOk && passOk) {
                loginFails.delete(ip);
                const token = crypto.randomBytes(32).toString('hex');
                sessions.set(token, Date.now() + SESSION_TTL_MS);
                console.log('🔓 Login ok');
                return sendJSON(res, 200, { success: true },
                    { 'Set-Cookie': sessionCookie(req, token, SESSION_TTL_MS / 1000) });
            }
            const f = fail && fail.until <= Date.now() ? { count: 0 } : (fail || { count: 0 });
            f.count += 1;
            if (f.count >= 5) { f.until = Date.now() + 15 * 60 * 1000; f.count = 0; }
            loginFails.set(ip, f);
            console.warn('🔒 Login mislukt');
            return sendJSON(res, 401, { error: 'Ongeldige gebruikersnaam of wachtwoord.' });
        });
        return;
    }

    // Poort voor alle schrijf-/beheer-endpoints
    if (PROTECTED_API.includes(pathname)) {
        if (!isAuthed(req)) return sendJSON(res, 401, { error: 'Niet ingelogd.' });
        if (req.method === 'POST') {
            const origin = req.headers.origin;
            if (origin) {
                let ok = false;
                try { ok = new URL(origin).host === req.headers.host; } catch {}
                if (!ok) return sendJSON(res, 403, { error: 'Forbidden' });
            }
            if (Number(req.headers['content-length'] || 0) > MAX_BODY_BYTES) {
                return sendJSON(res, 413, { error: 'Payload te groot.' });
            }
        }
    }

    // SAVE
    if (req.url === '/api/save' && req.method === 'POST') {
        let body = '';

        req.on('data', chunk => {
            body += chunk.toString();
        });

        req.on('end', () => {
            try {
                const { page, html, force, baseVersion } = JSON.parse(body);
                const cleaned = stripGjsWrapperMinHeight(html);

                // Conflictdetectie: als de client meestuurt op welke versie hij
                // zijn bewerking baseerde, en die komt niet overeen met wat er
                // nu op schijf staat, dan heeft iemand anders (of een ander
                // tabblad) er tussendoor gezeten. Niet blind overschrijven.
                if (!force && baseVersion) {
                    const nu = pageVersion(page);
                    if (nu && nu !== baseVersion) {
                        console.warn(`🛑 [SAVE] conflict op "${page}": basis ${baseVersion} vs huidig ${nu}`);
                        res.writeHead(409, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({
                            error: `Conflict: "${page}" is op de server gewijzigd nadat jij hem opende. ` +
                                   `Herlaad de pagina, of sla nogmaals op om de serverversie te overschrijven.`,
                            code: 'PAGE_CONFLICT', currentVersion: nu, baseVersion
                        }));
                        return;
                    }
                }

                // Guard: overschrijf een gevulde pagina niet met (bijna) niets.
                // Dit vangt de situatie af waarin de editor nog niet geladen was
                // en een lege canvas als "opgeslagen" content wegschrijft.
                const existing = parsePageFile(pageFilePath(sanitizePageName(page) || ''));
                const oldLen = existing ? existing.html.trim().length : 0;
                const newLen = String(cleaned || '').trim().length;
                if (!force && oldLen > 200 && newLen < oldLen * 0.2) {
                    console.warn(`🛑 [SAVE] geweigerd voor "${page}": ${oldLen} → ${newLen} tekens`);
                    res.writeHead(409, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({
                        error: `Save geweigerd: dit zou "${page}" terugbrengen van ${oldLen} naar ${newLen} tekens. ` +
                               `Stuur force:true als dit bedoeld is.`,
                        code: 'PAGE_WOULD_LOSE_CONTENT', oldLen, newLen
                    }));
                    return;
                }

                // Schrijf alleen deze ene pagina. Andere pagina-files worden
                // niet aangeraakt.
                writeData(page, cleaned);
                console.log(`💾 Saved page "${page}" → ${pageFilePath(page)}`);

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, version: pageVersion(page) }));
            } catch (e) {
                console.error(e);
                res.writeHead(500);
                res.end(JSON.stringify({ error: 'Save failed: ' + e.message }));
            }
        });

        return;
    }


    if (req.url === '/api/swf') {
        const gamesDir = path.join(__dirname, 'Games');
        const files = collectSwfFiles(gamesDir);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(files));
        return;
    }

    if (req.url === '/api/files') {
        const baseDir = __dirname;
        function walk(dir) {
            let results = [];
            fs.readdirSync(dir).forEach(file => {
                const full = path.join(dir, file);
                if (fs.statSync(full).isDirectory()) {
                    results = results.concat(walk(full));
                } else {
                    if (file.match(/\.(jpg|png|gif|webp|svg|swf)$/i)) {
                        results.push(full.replace(baseDir, '').replace(/\\/g, '/'));
                    }
                }
            });
            return results;
        }
        try {
            const files = walk(baseDir);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(files));
        } catch (e) {
            console.error(e);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([]));
        }
        return;
    }



    // LOAD
    if (req.url === '/api/load') {
        const data = readData();
        const cleaned = {};
        for (const [key, val] of Object.entries(data)) {
            cleaned[key] = stripGjsWrapperMinHeight(val);
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cleaned));

        return;
    }

    // RENAME PAGE (hernoemt key in data.json, bv. bij verplaatsen van
    // pagina tussen top-level en submenu zodat URL-hash de nieuwe id volgt)
    if (req.url === '/api/rename-page' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                const { from, to } = JSON.parse(body);
                if (!from || !to || typeof from !== 'string' || typeof to !== 'string') {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'from/to required' }));
                    return;
                }
                if (from === to) {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: true, noop: true }));
                    return;
                }
                
                const data = readData();
                if (!Object.prototype.hasOwnProperty.call(data, from)) {
                    // Geen custom content voor deze key — dan is er ook niks te hernoemen.
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: true, skipped: 'no-content' }));
                    return;
                }
                if (Object.prototype.hasOwnProperty.call(data, to)) {
                    res.writeHead(409, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: `Target "${to}" already exists` }));
                    return;
                }

                // Schrijf naar nieuwe pagina-file. Verwijder de oude pas NADAT
                // is geverifieerd dat de nieuwe file bestaat en dezelfde content
                // bevat — anders raak je bij een mislukte write de pagina kwijt.
                writeData(to, data[from]);

                const verify = parsePageFile(pageFilePath(to));
                if (!verify || verify.html !== data[from]) {
                    console.error(`❌ Rename verificatie mislukt voor ${from} → ${to}; bronbestand blijft staan`);
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({
                        error: `Rename verificatie mislukt: "${to}" is niet correct weggeschreven. "${from}" is niet verwijderd.`
                    }));
                    return;
                }
                deletePageFile(from);

                console.log(`✅ Renamed page: ${from} → ${to}`);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (e) {
                console.error('❌ Rename page failed:', e);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Rename failed: ' + e.message }));
            }
        });
        return;
    }

    // SAVE MENU
    if (req.url === '/api/save-menu' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                const parsed = JSON.parse(body);
                const menuTree = parsed.menu || parsed; // Accept both formats
                const allowRemovals = parsed.allowRemovals === true;

                console.log('=== [SAVE MENU] ===');
                console.log('  Writing to:', MENU_FILE);
                console.log('  allowRemovals:', allowRemovals);

                writeMenu(menuTree, { allowRemovals });

                console.log('✅ [SAVE MENU] written to', MENU_FILE);

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (e) {
                // Een geweigerde save is geen serverfout maar een bewuste blokkade:
                // 409 zodat de client het verschil ziet en niet blind opnieuw probeert.
                if (e.code === 'MENU_WOULD_LOSE_ITEMS') {
                    console.warn('🛑 [SAVE MENU] geweigerd:', e.message);
                    res.writeHead(409, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: e.message, code: e.code, removed: e.removed }));
                    return;
                }
                console.error('❌ Save menu failed:', e);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Save menu failed: ' + e.message }));
            }
        });
        return;
    }

    // LOAD MENU
    if (req.url === '/api/load-menu') {
        const menu = readMenu();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(menu));
        return;
    }

    // VERSIES VAN ALLE PAGINA'S — de editor gebruikt dit om te zien of zijn
    // kopie nog actueel is (conflictdetectie tussen tabbladen).
    if (req.url.startsWith('/api/page-versions')) {
        const versions = {};
        try {
            for (const f of fs.readdirSync(CONTENT_DIR).filter(f => f.endsWith('.js'))) {
                const name = f.slice(0, -3);
                const v = pageVersion(name);
                if (v) versions[name] = v;
            }
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(versions));
        return;
    }

    // GESCHIEDENIS van een pagina: welke backups zijn er?
    if (pathname === '/api/history') {
        const q = new URL(req.url, 'http://x').searchParams;
        const page = sanitizePageName(q.get('page'));
        if (!page) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'geldige ?page= vereist' }));
            return;
        }
        const dir = path.join(PAGE_BACKUP_DIR, page);
        const items = [];
        try {
            for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort().reverse()) {
                const full = path.join(dir, f);
                const parsed = parsePageFile(full);
                items.push({
                    id: f.slice(0, -3),
                    tijd: f.slice(0, -3).replace(/-/g, (m, i) => (i === 4 || i === 7 ? '-' : m)),
                    bytes: fs.statSync(full).size,
                    tekens: parsed ? parsed.html.length : null,
                    preview: parsed ? parsed.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) : ''
                });
            }
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ page, versies: items }));
        return;
    }

    // HERSTEL een pagina naar een eerdere backup.
    if (req.url === '/api/restore' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                const { page, id } = JSON.parse(body);
                const safe = sanitizePageName(page);
                if (!safe || typeof id !== 'string' || !/^[\w.\-:]+$/.test(id)) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'page en id zijn vereist' }));
                    return;
                }
                const src = path.join(PAGE_BACKUP_DIR, safe, `${id}.js`);
                if (!fs.existsSync(src)) {
                    res.writeHead(404, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: `Versie "${id}" niet gevonden voor "${safe}"` }));
                    return;
                }
                const parsed = parsePageFile(src);
                if (!parsed) {
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Backup onleesbaar' }));
                    return;
                }
                // writeData maakt zelf eerst een backup van de huidige versie,
                // dus je kunt een herstel ook weer terugdraaien.
                writeData(safe, parsed.html);
                console.log(`♻️  Hersteld: ${safe} ← ${id}`);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    success: true, page: safe, hersteld: id,
                    tekens: parsed.html.length, version: pageVersion(safe)
                }));
            } catch (e) {
                console.error('❌ Restore failed:', e);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Herstel mislukt: ' + e.message }));
            }
        });
        return;
    }


    let decodedUrl;
    try {
        decodedUrl = decodeURIComponent(req.url);
    } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Bad Request');
        return;
    }
    // Strip query string en hash — anders wordt "/js/main.js?v=xyz" op disk
    // gezocht als letterlijke filename en krijg je 404 bij cache-busting.
    const qIdx = decodedUrl.search(/[?#]/);
    if (qIdx !== -1) decodedUrl = decodedUrl.slice(0, qIdx);

    // Serveer geen interne mappen/bestanden: backups, .git, node_modules,
    // en geen path-traversal via "..".
    if (/(^|\/)(\.backups|\.git|node_modules)(\/|$)/.test(decodedUrl) || decodedUrl.includes('..')
        || decodedUrl.includes('\0') || decodedUrl.includes('\\') || BLOCKED_STATIC.test(decodedUrl)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
    }
    let filePath = path.resolve(__dirname, '.' + (decodedUrl === '/' ? '/index.html' : decodedUrl));
    // Het opgeloste pad moet binnen de site-map blijven.
    if (filePath !== __dirname && !filePath.startsWith(__dirname + path.sep)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
    }

    const extname = path.extname(filePath).toLowerCase();
    let contentType = 'text/html';
    
    const mimeTypes = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
        '.swf': 'application/x-shockwave-flash',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
        '.eot': 'application/vnd.ms-fontobject'
    };
    
    contentType = mimeTypes[extname] || 'application/octet-stream';
    
    fs.readFile(filePath, (err, data) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end('<h1>404 - File Not Found</h1>', 'utf-8');
            } else {
                res.writeHead(500);
                res.end('Server Error', 'utf-8');
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(data);
        }
    });
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Exiting.`);
        process.exit(1);
    } else {
        console.error('Server error:', err);
    }
});

server.listen(PORT, HOST, () => {
    console.log('=================================================');
    console.log('Server running on port', PORT);
    console.log('Serving files from:', __dirname);
    console.log('CONTENT_DIR =', CONTENT_DIR);
    console.log('  exists:', fs.existsSync(CONTENT_DIR));
    console.log('MENU_FILE =', MENU_FILE);
    console.log('  exists:', fs.existsSync(MENU_FILE));
    // Migreer legacy data.json naar per-page files
    migrateLegacyData();
    // Log aantal pagina-files
    try {
        const pages = fs.readdirSync(CONTENT_DIR).filter(f => f.endsWith('.js'));
        console.log(`📄 Loaded ${pages.length} page file(s) from content/`);
        pages.forEach(p => console.log(`   - ${p}`));
    } catch {}
    console.log('=================================================');
});
