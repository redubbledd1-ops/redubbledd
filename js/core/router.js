/**
 * Router Module
 * 
 * Handles navigatie tussen pagina's:
 * - Hash-based routing (#home, #projects, etc.)
 * - Pagina transitions
 * - History management
 */

import { $, $$, show, hide, toggleClass } from '../utils/dom.js';
import { log } from '../utils/helpers.js';
import { loadPageContent } from './api.js';
import { setMainTitle } from '../components/titleMorph.js';

let currentPage = null;
let onPageChangeCallback = null;

/**
 * Initialiseer router
 */
export function initRouter(onPageChange) {
    onPageChangeCallback = onPageChange;
    
    // Listen naar hash changes
    window.addEventListener('hashchange', handleHashChange);
    
    // Intercept clicks op interne links (zowel hash-only als absolute URLs
    // die naar dezelfde site verwijzen), zodat ze binnen de SPA navigeren
    // i.p.v. een nieuwe tab te openen of een full page reload te doen.
    document.addEventListener('click', handleInternalLinkClick, true);
    
    // Handle initial page load
    handleHashChange();
    
    log('Router initialized', 'info');
}

/**
 * Intercept clicks op <a> elementen die naar een interne pagina wijzen.
 * - #page              → SPA-navigatie
 * - /#page             → SPA-navigatie
 * - https://host/#page → SPA-navigatie (zelfde host)
 * target="_blank" op interne links wordt genegeerd.
 * Externe URLs (andere host) en niet-hash paden worden niet aangeraakt.
 */
function handleInternalLinkClick(event) {
    // Respecteer modifier-keys en middle-click (user wil bewust nieuwe tab)
    if (event.defaultPrevented) return;
    if (event.button !== undefined && event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    
    const anchor = event.target.closest && event.target.closest('a[href]');
    if (!anchor) return;
    
    const href = anchor.getAttribute('href');
    if (!href) return;
    
    // Skip download-links expliciet
    if (anchor.hasAttribute('download')) return;
    
    let hashTarget = null;
    
    if (href.startsWith('#')) {
        // Pure hash link: #projects
        hashTarget = href.slice(1);
    } else {
        // Probeer te parsen als URL t.o.v. huidige locatie
        let url;
        try {
            url = new URL(href, window.location.href);
        } catch {
            return;
        }
        
        // Alleen behandelen als zelfde origin én er een hash is
        // (of het pad naar de root wijst met een hash).
        if (url.origin !== window.location.origin) return;
        if (!url.hash) return;
        
        // Alleen root-paden: '/', '', of huidige pathname
        const samePath = url.pathname === window.location.pathname || url.pathname === '/' || url.pathname === '';
        if (!samePath) return;
        
        hashTarget = url.hash.slice(1);
    }
    
    if (!hashTarget) return;
    
    event.preventDefault();
    // Geen stopPropagation: menu.js en andere element-handlers mogen nog
    // hun eigen logica uitvoeren (bv. submenu sluiten).
    
    log(`🔗 Intercepted internal link → #${hashTarget}`, 'info');
    
    // Forceer re-routing ook als hash al gelijk is
    if (window.location.hash === `#${hashTarget}`) {
        navigateTo(hashTarget);
    } else {
        window.location.hash = hashTarget;
    }
}

/**
 * Handle hash change events
 */
function handleHashChange() {
    let hash = window.location.hash.slice(1);
    
    log(`📍 Hash changed: "${hash}"`, 'info');
    
    // BELANGRIJK: Lege hash = home page (https://redubbledd.com/)
    if (!hash || hash === '') {
        hash = 'home';
        log('📍 Empty hash detected, routing to home', 'info');
    }
    
    navigateTo(hash);
}

/**
 * Navigeer naar een pagina
 */
export async function navigateTo(pageName) {
    if (currentPage === pageName) {
        log(`Already on page: ${pageName}`, 'info');
        return;
    }
    
    log(`🔄 Navigating to: ${pageName}`, 'info');
    
    const oldPage = currentPage;
    currentPage = pageName;
    
    // Update URL hash
    if (window.location.hash !== `#${pageName}`) {
        window.location.hash = pageName;
        log(`Updated URL hash to: #${pageName}`, 'info');
    }
    
    // Update body classes
    const body = document.body;
    toggleClass(body, 'is-home', pageName === 'home');
    toggleClass(body, 'is-booting', false);
    
    // Hide all pages
    const pages = $$('.page');
    pages.forEach(page => hide(page));
    log(`Hidden ${pages.length} pages`, 'info');
    
    // Scroll naar boven bij page change — een nieuwe pagina moet altijd
    // bovenaan beginnen, niet op de scroll-positie van de vorige pagina.
    try {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
    } catch {}
    
    // Show target page
    const targetPage = $(`.page[data-page="${pageName}"]`);
    if (targetPage) {
        show(targetPage);
        log(`Showing page: ${pageName}`, 'info');
        
        // Ook de page-container zelf scrollen voor het geval die eigen scroll heeft
        try { targetPage.scrollTop = 0; } catch {}
        
        // Laad content als het nog niet geladen is
        if (!targetPage.dataset.loaded && pageName !== 'editor') {
            log(`Loading content for: ${pageName}`, 'info');
            const content = await loadPageContent(pageName);
            targetPage.innerHTML = content;
            targetPage.dataset.loaded = 'true';
        }
    } else {
        log(`❌ Page not found: ${pageName}`, 'error');
    }
    
    // Update active menu item
    updateActiveMenuItem(pageName);
    
    // Update page title
    updatePageTitle(pageName);
    
    // Trigger callback
    if (onPageChangeCallback) {
        onPageChangeCallback(pageName, oldPage);
    }
    
    log(`✅ Navigation complete: ${oldPage} → ${pageName}`, 'info');
}

/**
 * Update active menu item styling
 */
function updateActiveMenuItem(pageName) {
    const menuItems = $$('.menu-item');
    menuItems.forEach(item => {
        const isActive = item.dataset.page === pageName;
        toggleClass(item, 'active', isActive);
    });
}

/**
 * Update page title — zowel browser tab als zichtbare <h1 class="main-title">.
 * Voor submenu items (zoals "projects-frankybird") die geen eigen menu-item
 * hebben, valt hij terug op de parent prefix lookup, en als laatste op de
 * pagina-naam zelf (capitalized).
 */
function updatePageTitle(pageName) {
    let title = null;
    
    // 1. Direct match op .menu-item (top-level pagina's)
    const menuItem = $(`.menu-item[data-page="${pageName}"]`);
    if (menuItem?.dataset.title) {
        title = menuItem.dataset.title;
    }
    
    // 2. Submenu item lookup (.submenu-item heeft data-page maar geen data-title;
    //    haal title uit de tekst van de link in de menu-tree)
    if (!title) {
        const submenuLink = $(`.submenu-item[data-page="${pageName}"]`);
        if (submenuLink) title = submenuLink.textContent.trim();
    }
    
    // 3. Fallback: maak van "projects-frankybird" → "FrankyBird"
    if (!title) {
        const last = pageName.split('-').pop() || pageName;
        title = last.charAt(0).toUpperCase() + last.slice(1);
    }
    
    // Browser tab
    document.title = title;
    
    // Zichtbare H1 boven de site — met per-letter morph animatie
    setMainTitle(title);
}

/**
 * Get current page
 */
export function getCurrentPage() {
    return currentPage;
}

/**
 * Go back to previous page
 */
export function goBack() {
    window.history.back();
}
