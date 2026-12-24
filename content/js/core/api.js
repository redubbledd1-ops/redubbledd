/**
 * API Module
 * 
 * Handles alle server communicatie:
 * - Opslaan/laden van pagina content
 * - Image uploads en listing
 * - File management
 */

import { log } from '../utils/helpers.js';

const API_BASE = '';  // Relatief pad, server draait op zelfde origin

/**
 * Fetch wrapper met error handling
 */
async function fetchJSON(url, options = {}) {
    try {
        const response = await fetch(url, {
            headers: {
                'Content-Type': 'application/json',
                ...options.headers
            },
            ...options
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        return await response.json();
    } catch (error) {
        log(`API Error: ${error.message}`, 'error');
        throw error;
    }
}

/**
 * Laad alle page data van server (bij init)
 */
export async function loadAllPageData() {
    try {
        log('📥 Loading all page data from server...', 'info');
        
        const response = await fetch('/api/load');
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        // Zet data in window.pageContent (zoals oude code)
        window.pageContent = data || {};
        
        log(`✅ Loaded ${Object.keys(data || {}).length} pages from server`, 'info');
        console.log('Loaded page data:', Object.keys(window.pageContent));
        
        return data;
    } catch (error) {
        log(`❌ Failed to load page data: ${error.message}`, 'error');
        window.pageContent = {};
        return {};
    }
}

/**
 * Laad pagina content van server
 */
export async function loadPageContent(pageName) {
    try {
        log(`Loading content for: ${pageName}`, 'info');
        
        // Gebruik window.pageContent als die al geladen is
        if (window.pageContent && window.pageContent[pageName]) {
            log(`✅ Found content in pageContent cache`, 'info');
            return window.pageContent[pageName];
        }
        
        // Anders probeer van localStorage
        const cached = localStorage.getItem(`page_${pageName}`);
        if (cached) {
            log(`Found content in localStorage`, 'info');
            return cached;
        }
        
        log(`No content found for: ${pageName}`, 'warn');
        return '';
    } catch (error) {
        log(`Failed to load page: ${error.message}`, 'error');
        return '';
    }
}

/**
 * Sla pagina content op naar server
 */
export async function savePageContent(pageName, content) {
    try {
        log(`💾 Saving content for: ${pageName}`, 'info');
        log(`Content length: ${content.length} characters`, 'info');
        
        console.log('SAVING RAW HTML:', content.slice(0, 200) + '...');
        
        // POST naar server (zoals oude code: html field, niet content)
        const response = await fetch('/api/save', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                page: pageName,
                html: content  // ← BELANGRIJK: html field, niet content!
            })
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const result = await response.json();
        log(`✅ Save successful for: ${pageName}`, 'info');
        console.log('DONE SAVE');
        
        // Update in-memory cache
        if (!window.pageContent) window.pageContent = {};
        window.pageContent[pageName] = content;
        
        // Remove data-loaded so the page section reloads next visit
        const pageSection = document.querySelector(`.page[data-page="${pageName}"]`);
        if (pageSection) delete pageSection.dataset.loaded;
        
        // Ook opslaan in localStorage als backup
        localStorage.setItem(`page_${pageName}`, content);
        
        return result;
    } catch (error) {
        log(`❌ Save failed: ${error.message}`, 'error');
        console.error('Save error:', error);
        
        // Fallback naar localStorage
        log('Falling back to localStorage', 'warn');
        localStorage.setItem(`page_${pageName}`, content);
        
        throw error;
    }
}

/**
 * Hernoem een pagina (key in data.json) bij verplaatsen tussen top-level en submenu
 */
export async function renamePage(from, to) {
    if (from === to) return { success: true, noop: true };
    try {
        log(`↪️  Renaming page: ${from} → ${to}`, 'info');
        const response = await fetch('/api/rename-page', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ from, to })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
            log(`⚠️ Rename page failed: ${result.error || response.status}`, 'warn');
            return { success: false, error: result.error };
        }
        
        // Verplaats ook window.pageContent cache + localStorage zodat de
        // frontend meteen de nieuwe key gebruikt zonder page reload.
        if (window.pageContent && window.pageContent[from] !== undefined) {
            window.pageContent[to] = window.pageContent[from];
            delete window.pageContent[from];
        }
        const cached = localStorage.getItem(`page_${from}`);
        if (cached !== null) {
            localStorage.setItem(`page_${to}`, cached);
            localStorage.removeItem(`page_${from}`);
        }
        
        log(`✅ Page renamed: ${from} → ${to}`, 'info');
        return result;
    } catch (error) {
        log(`❌ Rename page error: ${error.message}`, 'error');
        return { success: false, error: error.message };
    }
}

/**
 * Haal lijst van alle images op
 */
export async function getImageList() {
    try {
        const files = await fetchJSON('/api/files');
        // Filter alleen images
        return files.filter(file => 
            /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(file)
        );
    } catch (error) {
        log(`Failed to load images: ${error.message}`, 'error');
        return [];
    }
}

/**
 * Haal lijst van SWF files op
 */
export async function getSwfList() {
    try {
        return await fetchJSON('/api/swf');
    } catch (error) {
        log(`Failed to load SWF files: ${error.message}`, 'error');
        return [];
    }
}

/**
 * Upload image (placeholder voor toekomstige implementatie)
 */
export async function uploadImage(file) {
    try {
        const formData = new FormData();
        formData.append('image', file);
        
        // TODO: Implementeer upload endpoint
        log('Image upload not yet implemented', 'warn');
        
        return { success: false, message: 'Upload not implemented' };
    } catch (error) {
        log(`Upload failed: ${error.message}`, 'error');
        throw error;
    }
}
