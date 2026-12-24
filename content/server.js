const http = require('http');
const fs = require('fs');
const path = require('path');

// ╔════════════════════════════════════════════════════════════════════════╗
// ║  BELANGRIJK — PAGE DATA OPSLAG LOCATIE                                 ║
// ║                                                                        ║
// ║  Alle pagina-content wordt opgeslagen in: backend/content/<naam>.js    ║
// ║  Menu-structuur wordt opgeslagen in:     backend/content/menu.json     ║
// ║                                                                        ║
// ║  Deze locatie is VAST. Verander CONTENT_DIR hieronder NOOIT.           ║
// ║                                                                        ║
// ║  ⚠ DEPLOY-REGEL ⚠                                                       ║
// ║  Bij uploaden naar server (FileZilla/rsync/wat-dan-ook):               ║
// ║  UPLOAD NOOIT de content/ map vanaf je lokale machine naar de server.  ║
// ║  Dat overschrijft de live-edits die via de editor zijn gemaakt.        ║
// ║  Sluit content/ expliciet uit in je deploy-tool.                       ║
// ╚════════════════════════════════════════════════════════════════════════╝
//
// Format: window.pageContent['<pageName>'] = `<html>`;
// Dit is leesbaar op disk, en werkt ook als statische <script>-fallback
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

// Schrijf één pagina-file met geescapete HTML.
const writePageFile = (pageName, html) => {
    try { fs.mkdirSync(CONTENT_DIR, { recursive: true }); } catch {}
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

const writeMenu = (menuTree) => {
    // Zorg dat content/ map bestaat (mocht die in een schone deploy ontbreken)
    const dir = path.dirname(MENU_FILE);
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    fs.writeFileSync(MENU_FILE, JSON.stringify(menuTree, null, 2));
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

const server = http.createServer((req, res) => {
    // SAVE
    if (req.url === '/api/save' && req.method === 'POST') {
        let body = '';

        req.on('data', chunk => {
            body += chunk.toString();
        });

        req.on('end', () => {
            try {
                const { page, html } = JSON.parse(body);
                const cleaned = stripGjsWrapperMinHeight(html);
                // Schrijf alleen deze ene pagina. Andere pagina-files worden
                // niet aangeraakt.
                writeData(page, cleaned);
                console.log(`💾 Saved page "${page}" → ${pageFilePath(page)}`);

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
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

                // Schrijf naar nieuwe pagina-file, verwijder de oude.
                writeData(to, data[from]);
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
                
                console.log('=== [SAVE MENU] ===');
                console.log('  Writing to:', MENU_FILE);
                console.log('  Legacy path:', LEGACY_MENU_FILE);
                console.log('  Tree:', JSON.stringify(menuTree));
                
                writeMenu(menuTree);
                
                console.log('✅ [SAVE MENU] written to', MENU_FILE);
                console.log('   File exists now:', fs.existsSync(MENU_FILE));
                console.log('   Legacy still exists:', fs.existsSync(LEGACY_MENU_FILE));
                
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (e) {
                console.error('❌ Save menu failed:', e);
                res.writeHead(500);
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
    let filePath = path.join(__dirname, decodedUrl === '/' ? 'index.html' : decodedUrl);
    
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
