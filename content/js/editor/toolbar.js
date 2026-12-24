/**
 * Toolbar Module
 * 
 * Editor toolbar UI controls:
 * - Save button
 * - Page selector
 * - Editor controls
 */

import { $, on } from '../utils/dom.js';
import { log } from '../utils/helpers.js';
import { savePageContent } from '../core/api.js';
import { setState } from '../core/app.js';
import { clearSelection } from './selection.js';
import { loadEditorContent } from './editor.js';

const LAST_PAGE_KEY = 'editor_lastEditedPage';

let currentPageName = (() => {
    try {
        return localStorage.getItem(LAST_PAGE_KEY) || 'home';
    } catch {
        return 'home';
    }
})();
let saveCallback = null;

/**
 * Initialiseer toolbar
 */
export function initToolbar(onSave) {
    saveCallback = onSave;
    
    const saveButton = $('#save-content');
    const pageSelect = $('#page-select');
    
    if (saveButton) {
        log('✅ Save button found, attaching click handler', 'info');
        on(saveButton, 'click', handleSave);
    } else {
        log('❌ Save button NOT found!', 'error');
    }
    
    if (pageSelect) {
        on(pageSelect, 'change', handlePageChange);
        
        // Probeer de laatst-bewerkte pagina te selecteren; als die niet meer
        // bestaat (bv. verwijderd uit menu), val terug op de huidige waarde.
        const hasOption = Array.from(pageSelect.options).some(o => o.value === currentPageName);
        if (hasOption && pageSelect.value !== currentPageName) {
            pageSelect.value = currentPageName;
        } else if (!hasOption) {
            currentPageName = pageSelect.value;
        }
        log(`Page selector initialized with: ${currentPageName}`, 'info');
    }
    
    log('Toolbar initialized', 'info');
}

/**
 * Handle save button click
 */
async function handleSave() {
    log('🖱️ Save button clicked!', 'info');
    
    if (!saveCallback) {
        log('❌ No save callback defined', 'warn');
        return;
    }
    
    try {
        log(`💾 Starting save for page: ${currentPageName}`, 'info');
        
        const content = saveCallback();
        log(`📝 Got content from editor (${content.length} chars)`, 'info');
        
        await savePageContent(currentPageName, content);
        
        // Onthoud dat dit de laatst-bewerkte pagina is
        try { localStorage.setItem(LAST_PAGE_KEY, currentPageName); } catch {}
        
        // Reset selection en dirty state
        clearSelection();
        setState('isDirty', false);
        
        // Visual feedback
        showSaveSuccess();
        
        log('✅ Page saved successfully!', 'info');
    } catch (error) {
        log(`❌ Save failed: ${error.message}`, 'error');
        console.error('Save error details:', error);
        showSaveError();
    }
}

/**
 * Handle page selector change
 */
async function handlePageChange(event) {
    const newPage = event.target.value;
    
    if (newPage !== currentPageName) {
        log(`🔄 Switching editor to page: ${newPage}`, 'info');
        currentPageName = newPage;
        
        // Onthoud voor volgende editor-sessie
        try { localStorage.setItem(LAST_PAGE_KEY, newPage); } catch {}
        
        // Laad nieuwe page content in editor
        await loadEditorContent(newPage);
        
        log(`✅ Loaded page: ${newPage}`, 'info');
    }
}

/**
 * Get current page name
 */
export function getCurrentPageName() {
    return currentPageName;
}

/**
 * Set current page name
 */
export function setCurrentPageName(pageName) {
    currentPageName = pageName;
    const pageSelect = $('#page-select');
    if (pageSelect) {
        pageSelect.value = pageName;
    }
}

/**
 * Show save success feedback
 */
function showSaveSuccess() {
    const saveButton = $('#save-content');
    if (saveButton) {
        const originalText = saveButton.textContent;
        saveButton.textContent = '✓ Saved!';
        saveButton.style.background = '#00aa00';
        
        setTimeout(() => {
            saveButton.textContent = originalText;
            saveButton.style.background = '';
        }, 2000);
    }
}

/**
 * Show save error feedback
 */
function showSaveError() {
    const saveButton = $('#save-content');
    if (saveButton) {
        const originalText = saveButton.textContent;
        saveButton.textContent = '✗ Error!';
        saveButton.style.background = '#aa0000';
        
        setTimeout(() => {
            saveButton.textContent = originalText;
            saveButton.style.background = '';
        }, 2000);
    }
}

/**
 * Enable/disable toolbar
 */
export function setToolbarEnabled(enabled) {
    const saveButton = $('#save-content');
    const pageSelect = $('#page-select');
    
    if (saveButton) saveButton.disabled = !enabled;
    if (pageSelect) pageSelect.disabled = !enabled;
}
