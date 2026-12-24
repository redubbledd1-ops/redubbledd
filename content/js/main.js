/**
 * Main Entry Point
 * 
 * Initialisatie van de volledige applicatie.
 * Dit bestand wordt als eerste geladen en start alle modules.
 */

import { initApp, setState } from './core/app.js';
import { initRouter } from './core/router.js';
import { initMenu, setSubmenuData } from './components/menu.js';
import { initEditor } from './editor/editor.js';
import { loadAllPageData } from './core/api.js';
import { ready } from './utils/dom.js';
import { log } from './utils/helpers.js';

/**
 * Initialize particles background
 */
function initParticles() {
    if (typeof tsParticles === 'undefined') {
        log('tsParticles not loaded', 'warn');
        return;
    }
    
    tsParticles.load('tsparticles', {
        background: {
            color: '#000000'  // Zwarte achtergrond
        },
        particles: {
            number: { value: 30, density: { enable: false } },
            color: { value: '#ffffff' },
            opacity: { value: 0.85, random: false },
            size: { value: { min: 1.2, max: 3 }, random: true },
            links: {
                enable: true,
                distance: 250,
                color: '#ff0000',  // Rode lijnen
                opacity: 1,
                width: 3
            },
            move: {
                enable: true,
                speed: 0.6,
                direction: 'none',
                random: false,
                straight: false,
                outModes: { default: 'out' },
                bounce: false
            }
        },
        interactivity: {
            detectOn: 'canvas',
            events: {
                onHover: { enable: false },
                onClick: { enable: false },
                resize: false
            }
        },
        retina_detect: true,
        fpsLimit: 40,
        fullScreen: { enable: true }
    });
    
    log('Particles initialized', 'info');
}

/**
 * Set editor menu item visibility
 */
function setEditorVisible(visible) {
    const editorMenuItem = document.querySelector('.menu-item[data-page="editor"]');
    const editorListItem = editorMenuItem ? editorMenuItem.closest('li') : null;
    
    if (editorListItem) {
        editorListItem.style.display = visible ? '' : 'none';
        log(`Editor menu ${visible ? 'shown' : 'hidden'}`, 'info');
    }
}

/**
 * Login credentials check — single source of truth voor console + login pagina.
 * Returned object: { success: boolean, message: string }
 */
function performLogin(user, pass) {
    if (user === 'redubbledd' && pass === '[VERWIJDERD]') {
        setState('isLoggedIn', true);
        localStorage.setItem('isLoggedIn', 'true');
        setEditorVisible(true);
        log('✅ User logged in successfully', 'info');
        return { success: true, message: 'Login successful!' };
    }
    log('❌ Login failed: invalid credentials', 'error');
    return { success: false, message: 'Ongeldige gebruikersnaam of wachtwoord.' };
}

/**
 * Logout — single source of truth.
 */
function performLogout() {
    setState('isLoggedIn', false);
    localStorage.removeItem('isLoggedIn');
    setEditorVisible(false);
    log('User logged out', 'info');
}

/**
 * Koppel de submit-handler aan het login-formulier. Het formulier zelf
 * staat statisch in index.html (robuuster — geen lege pagina bij cache-issues).
 */
function initLoginPage() {
    const form = document.getElementById('login-form');
    if (!form) {
        log('Login form not found in DOM', 'warn');
        return;
    }
    if (form.dataset.bound === 'true') return;
    form.dataset.bound = 'true';
    
    const msg = document.getElementById('login-msg');
    const userInput = document.getElementById('login-user');
    const passInput = document.getElementById('login-pass');
    
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const user = userInput.value.trim();
        const pass = passInput.value;
        
        const result = performLogin(user, pass);
        if (msg) {
            msg.textContent = result.message;
            msg.className = 'login-msg ' + (result.success ? 'login-msg--ok' : 'login-msg--err');
        }
        
        if (result.success) {
            passInput.value = '';
            setTimeout(() => {
                window.location.hash = 'editor';
            }, 400);
        }
    });
    
    log('Login form handler bound', 'info');
}

/**
 * Check and restore login status
 */
function checkLoginStatus() {
    // BELANGRIJK: Editor moet standaard verborgen zijn
    setEditorVisible(false);
    
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    
    if (isLoggedIn) {
        setState('isLoggedIn', true);
        setEditorVisible(true);
        log('✅ Login status restored from localStorage', 'info');
    } else {
        setState('isLoggedIn', false);
        log('🔒 User not logged in - Editor hidden', 'info');
    }
    
    return isLoggedIn;
}

/**
 * Handle page changes
 */
function onPageChange(newPage, oldPage) {
    log(`Page changed: ${oldPage} -> ${newPage}`, 'info');
    
    // Check login voor editor toegang
    if (newPage === 'editor') {
        const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
        
        if (!isLoggedIn) {
            log('❌ Editor access denied: not logged in', 'warn');
            
            // Toon lege pagina (verberg editor content)
            const editorPage = document.querySelector('.page[data-page="editor"]');
            if (editorPage) {
                editorPage.innerHTML = '<div style="padding:40px;text-align:center;color:#666;">Access Denied</div>';
            }
            
            // Redirect naar home
            setTimeout(() => {
                window.location.hash = '#home';
            }, 500);
            return;
        }
        
        // Initialiseer editor als we naar editor pagina gaan
        if (oldPage !== 'editor') {
            setTimeout(() => {
                initEditor();
            }, 100);
        }
    }
}

/**
 * Initialize command console (Easter egg)
 */
function initCommandConsole() {
    const console = document.getElementById('cmd-console');
    const input = document.getElementById('cmd-input');
    const output = document.getElementById('cmd-output');
    
    if (!console || !input || !output) return;
    
    let isOpen = false;
    let realInput = ''; // Voor password masking
    
    // Helper: print line to console
    function printLine(text, type = 'info') {
        const line = document.createElement('div');
        line.textContent = text;
        const colors = {
            error: '#ff4444',
            success: '#00ff00',
            info: '#00ffcc',
            warning: '#ffaa00',
            input: '#ffffff'
        };
        line.style.color = colors[type] || '#00ff00';
        output.appendChild(line);
        output.scrollTop = output.scrollHeight;
    }
    
    // Helper: update display with password masking
    function updateDisplay() {
        const parts = realInput.split(/\s+/);
        if (parts[0] === 'login') {
            const username = parts[1] || '';
            const password = parts.slice(2).join(' ');
            const masked = password ? '*'.repeat(password.length) : '';
            input.value = ('login ' + username + ' ' + masked).trim();
        } else {
            input.value = realInput;
        }
    }
    
    // Toggle console met Escape key
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            isOpen = !isOpen;
            console.style.display = isOpen ? 'flex' : 'none';
            if (isOpen) {
                realInput = '';
                input.value = '';
                input.focus();
                log('Console opened', 'info');
            } else {
                input.blur();
                log('Console closed', 'info');
            }
        }
    });
    
    // Handle input with password masking
    input.addEventListener('keydown', (e) => {
        // Escape sluit de console (wordt ook door de window-listener afgehandeld,
        // maar we laten 'm hier door-propageren zodat die logica wint).
        if (e.key === 'Escape') {
            return;
        }
        
        if (e.key === 'Enter') {
            e.preventDefault();
            const cmd = realInput.trim();
            if (cmd) {
                executeCommand(cmd, printLine);
                realInput = '';
                input.value = '';
            }
            return;
        }
        
        // Handle backspace
        if (e.key === 'Backspace') {
            e.preventDefault();
            realInput = realInput.slice(0, -1);
            updateDisplay();
            return;
        }
        
        // Handle regular characters
        if (e.key.length === 1) {
            e.preventDefault();
            realInput += e.key;
            updateDisplay();
        }
    });
    
    log('Command console initialized (Escape key)', 'info');
}

/**
 * Execute console command
 */
function executeCommand(cmd, printLine) {
    const parts = cmd.trim().split(/\s+/);
    const command = parts[0].toLowerCase();
    const args = parts.slice(1);
    
    // Echo command (with password masking)
    if (command === 'login') {
        const user = parts[1] || '';
        const stars = parts[2] ? '*'.repeat(parts[2].length) : '';
        printLine('> login ' + user + ' ' + stars, 'input');
    } else {
        printLine('> ' + cmd, 'input');
    }
    
    log(`🎮 Command executed: ${command}`, 'info');
    
    // LOGIN
    if (command === 'login') {
        const user = args[0];
        const pass = args[1];
        
        log(`🔐 Login attempt: user=${user}`, 'info');
        const result = performLogin(user, pass);
        printLine(result.success ? '✅ ' + result.message : '❌ ' + result.message,
                  result.success ? 'success' : 'error');
        return;
    }
    
    // LOGOUT
    if (command === 'logout') {
        performLogout();
        printLine('👋 Logged out.', 'warning');
        
        // Redirect if on editor page
        if (window.location.hash === '#editor') {
            window.location.hash = '#home';
        }
        return;
    }
    
    // HELP
    if (command === 'help') {
        printLine('Available commands:', 'info');
        printLine('  login <user> <pass>  → authenticate', 'info');
        printLine('  logout               → sign out', 'info');
        printLine('  go <page>            → navigate', 'info');
        printLine('  clear                → clear console', 'info');
        printLine('  info                 → app info', 'info');
        printLine('  version              → version info', 'info');
        return;
    }
    
    // CLEAR
    if (command === 'clear') {
        const output = document.getElementById('cmd-output');
        if (output) output.innerHTML = '';
        return;
    }
    
    // INFO
    if (command === 'info') {
        printLine('RedubbledD.com - Custom Website Builder', 'success');
        printLine('Modular ES6 Architecture', 'info');
        return;
    }
    
    // VERSION
    if (command === 'version') {
        printLine('v1.0.0 - Modular Edition', 'success');
        return;
    }
    
    // GO / CD (navigation)
    if (command === 'go' || command === 'cd') {
        const page = args[0];
        if (!page) {
            printLine('Usage: go <page>', 'error');
            return;
        }
        window.location.hash = '#' + page;
        printLine('Navigating to ' + page + '...', 'success');
        return;
    }
    
    // TEST
    if (command === 'test') {
        printLine('Test command works ✅', 'success');
        return;
    }
    
    printLine(`Unknown command: ${command}`, 'error');
    printLine('Type "help" for available commands', 'info');
}

/**
 * Load saved menu structure from server
 */
async function loadSavedMenu() {
    let menuTree = null;
    
    // 1. Probeer server
    try {
        const response = await fetch('/api/load-menu');
        if (response.ok) {
            const serverTree = await response.json();
            if (serverTree && Array.isArray(serverTree) && serverTree.length > 0) {
                menuTree = serverTree;
                log('📥 Menu loaded from server', 'info');
            }
        }
    } catch (error) {
        log('⚠️ Could not load menu from server: ' + error.message, 'warn');
    }
    
    // 2. Fallback: localStorage backup (voorkomt dat hardcoded index.html menu
    //    terugkomt als de server tijdelijk unreachable is of menu.json mist)
    if (!menuTree) {
        try {
            const backup = localStorage.getItem('menuTree_backup');
            if (backup) {
                const parsed = JSON.parse(backup);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    menuTree = parsed;
                    log('♻️  Menu loaded from localStorage backup', 'warn');
                }
            }
        } catch {}
    }
    
    if (menuTree) {
        applyMenuStructure(menuTree);
        log('✅ Menu structure applied', 'info');
    } else {
        log('ℹ️  No saved menu found, using index.html defaults', 'info');
    }
}

/**
 * Apply menu structure to the real menu
 */
function applyMenuStructure(menuTree) {
    const menuList = document.querySelector('.side-menu .menu-list');
    if (!menuList) return;
    
    // Clear existing menu
    menuList.innerHTML = '';
    
    // Rebuild from tree
    menuTree.forEach(item => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = `#${item.id}`;
        a.className = 'menu-item';
        a.dataset.page = item.id;
        a.dataset.title = item.title;
        a.textContent = item.title;
        li.appendChild(a);
        menuList.appendChild(li);
    });
    
    // Add editor item (alleen als ingelogd)
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    if (isLoggedIn) {
        const editorLi = document.createElement('li');
        const editorA = document.createElement('a');
        editorA.href = '#editor';
        editorA.className = 'menu-item';
        editorA.dataset.page = 'editor';
        editorA.dataset.title = 'Editor';
        editorA.textContent = 'Editor';
        editorLi.appendChild(editorA);
        menuList.appendChild(editorLi);
    }
    
    // Update submenu data EN push het naar menu.js zodat de hover-submenu's
    // ook na een reload de actuele structuur tonen (fix: voorheen werd dit
    // alleen lokaal opgebouwd en nooit doorgegeven → submenu's verdwenen).
    const submenuData = {};
    menuTree.forEach(item => {
        if (item.children && item.children.length > 0) {
            submenuData[item.id] = item.children.map(child => ({
                name: child.title,
                page: child.id
            }));
        }
    });
    setSubmenuData(submenuData);
    log(`✅ Submenu data applied: ${Object.keys(submenuData).join(', ') || '(geen)'}`, 'info');
    
    // Zorg dat er voor elke menu-id (incl. submenu kinderen) een <section class="page">
    // bestaat — nieuwe pagina's uit de opgeslagen tree die niet in index.html staan
    // moeten anders niet navigeerbaar zijn.
    const pageContainer = document.querySelector('.page-container');
    if (pageContainer) {
        const allIds = [];
        menuTree.forEach(item => {
            allIds.push(item.id);
            if (item.children) item.children.forEach(c => allIds.push(c.id));
        });
        allIds.forEach(id => {
            if (!document.querySelector(`.page[data-page="${id}"]`)) {
                const section = document.createElement('section');
                section.className = 'page';
                section.dataset.page = id;
                section.hidden = true;
                pageContainer.appendChild(section);
            }
        });
    }
    
    // Verwijder juist ook page-sections die NIET meer in de menu tree staan
    // (oude verwijderde pagina's in index.html → zouden anders nog via URL
    // bereikbaar blijven). 'home', 'editor' en 'login' altijd bewaren —
    // die zijn system-pages en staan niet in de user-beheerde menu-tree.
    const keepSet = new Set(['home', 'editor', 'login']);
    menuTree.forEach(item => {
        keepSet.add(item.id);
        if (item.children) item.children.forEach(c => keepSet.add(c.id));
    });
    document.querySelectorAll('.page').forEach(section => {
        const id = section.dataset.page;
        if (id && !keepSet.has(id)) {
            section.remove();
            log(`🗑 Removed stale page section: ${id}`, 'info');
        }
    });
}

/**
 * Main application initialization
 */
async function main() {
    log('=== Application Starting ===', 'info');
    
    // Initialize core modules
    initApp();
    initParticles();
    
    // Load all page data from server
    log('📥 Loading all page data from server...', 'info');
    await loadAllPageData();
    
    // Load saved menu structure
    await loadSavedMenu();
    
    // Check login status
    checkLoginStatus();
    
    // Render login-pagina (formulier in #login sectie)
    initLoginPage();
    
    // Initialize router with page change callback
    initRouter(onPageChange);
    
    // Initialize menu
    initMenu();
    
    // Initialize command console
    initCommandConsole();
    
    // Hashchange listener voor editor access control — niet-ingelogde
    // gebruikers die naar #editor navigeren worden doorgestuurd naar #login.
    window.addEventListener('hashchange', () => {
        const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
        if (!isLoggedIn && window.location.hash === '#editor') {
            log('❌ Editor access blocked: not logged in → redirect to #login', 'warn');
            window.location.hash = 'login';
        }
    });
    
    log('=== Application Ready ===', 'info');
}

// Start when DOM is ready
ready(main);
