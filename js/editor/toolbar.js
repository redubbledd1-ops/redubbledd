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
import { savePageContent, getPageHistory, restorePageVersion } from '../core/api.js';
import { setState, getState } from '../core/app.js';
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

    attachUnloadGuard();
    addHistoryButton();

    log('Toolbar initialized', 'info');
}

/**
 * Knop "Versies" naast Opslaan: toont de backups van de huidige pagina
 * en laat je er één terugzetten.
 */
function addHistoryButton() {
    const saveButton = $('#save-content');
    if (!saveButton || document.getElementById('rd-history-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'rd-history-btn';
    btn.type = 'button';
    btn.textContent = '🕘 Versies';
    btn.title = 'Eerdere versies van deze pagina bekijken en terugzetten';
    btn.style.cssText = 'margin-left:8px;padding:6px 12px;background:rgba(255,255,255,0.08);' +
        'border:1px solid rgba(255,255,255,0.25);color:inherit;border-radius:4px;cursor:pointer;font-size:0.85rem;';
    btn.addEventListener('click', showHistoryPanel);
    saveButton.insertAdjacentElement('afterend', btn);
}

async function showHistoryPanel() {
    const bestaand = document.getElementById('rd-history-panel');
    if (bestaand) { bestaand.remove(); return; }

    const panel = document.createElement('div');
    panel.id = 'rd-history-panel';
    panel.style.cssText = 'position:fixed;top:60px;right:20px;width:380px;max-height:70vh;overflow:auto;' +
        'background:#1c1c1c;color:#eee;border:1px solid rgba(255,255,255,0.2);border-radius:8px;' +
        'padding:14px;z-index:99999;box-shadow:0 10px 40px rgba(0,0,0,0.6);font-size:0.85rem;';
    panel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong>Versies van "${currentPageName}"</strong>
        <button type="button" id="rd-history-close"
            style="background:none;border:none;color:#aaa;cursor:pointer;font-size:1.1rem;">✕</button>
      </div><div id="rd-history-list">Laden…</div>`;
    document.body.appendChild(panel);
    panel.querySelector('#rd-history-close').addEventListener('click', () => panel.remove());

    const list = panel.querySelector('#rd-history-list');
    try {
        const { versies } = await getPageHistory(currentPageName);
        if (!versies || !versies.length) {
            list.innerHTML = '<p style="color:#999;margin:0;">Nog geen eerdere versies. ' +
                'Vanaf de volgende keer opslaan wordt hier automatisch een backup bewaard.</p>';
            return;
        }
        list.innerHTML = '';
        versies.forEach((v, i) => {
            const rij = document.createElement('div');
            rij.style.cssText = 'padding:8px 0;border-top:1px solid rgba(255,255,255,0.12);';
            const wanneer = v.id.replace('T', ' om ').replace(/-(\d{2})-(\d{2})-(\d{3})Z$/, ':$1:$2');
            rij.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                    <span>${i === 0 ? '<strong>meest recent</strong> · ' : ''}${wanneer}</span>
                    <button type="button" style="padding:3px 10px;background:rgba(255,255,255,0.1);
                        border:1px solid rgba(255,255,255,0.25);color:#eee;border-radius:3px;cursor:pointer;">
                        Terugzetten</button>
                  </div>
                  <div style="color:#999;margin-top:3px;">${v.tekens} tekens — ${v.preview || '(geen tekst)'}</div>`;
            rij.querySelector('button').addEventListener('click', async () => {
                if (!confirm(`"${currentPageName}" terugzetten naar de versie van ${wanneer}?\n\n` +
                             `De huidige versie wordt eerst als backup bewaard, dus dit is omkeerbaar.`)) return;
                try {
                    const r = await restorePageVersion(currentPageName, v.id);
                    await loadEditorContent(currentPageName);
                    setState('isDirty', false);
                    panel.remove();
                    showSaveMessage(`✓ Teruggezet (${r.tekens} tekens)`, '#00aa00', 4000);
                } catch (e) {
                    alert('Terugzetten mislukt:\n\n' + e.message);
                }
            });
            list.appendChild(rij);
        });
    } catch (e) {
        list.innerHTML = `<p style="color:#f66;margin:0;">Geschiedenis ophalen mislukt: ${e.message}</p>`;
    }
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

        // Laatste vangnet vóór de server: een (bijna) lege editor terwijl de
        // pagina content hoort te hebben, betekent bijna altijd dat het laden
        // is mislukt — niet dat de gebruiker alles wilde wissen.
        const known = (window.pageContent && window.pageContent[currentPageName]) || '';
        const oudeLengte = known.trim().length;
        const nieuweLengte = String(content || '').trim().length;
        if (oudeLengte > 200 && nieuweLengte < oudeLengte * 0.2) {
            const doorgaan = confirm(
                `Let op — dit lijkt op dataverlies.\n\n` +
                `"${currentPageName}" heeft nu ${oudeLengte} tekens content, ` +
                `maar de editor wil er ${nieuweLengte} opslaan.\n\n` +
                `Dat gebeurt meestal als de pagina niet goed geladen is.\n` +
                `Weet je zeker dat je wilt opslaan?`
            );
            if (!doorgaan) {
                log('🛑 Save door gebruiker geannuleerd (mogelijk dataverlies)', 'warn');
                showSaveMessage('Niet opgeslagen', '#aa6600');
                return;
            }
        }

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

        // Conflict: iemand anders (of een ander tabblad) heeft deze pagina
        // gewijzigd. Geef de keuze in plaats van stilzwijgend overschrijven.
        if (error.code === 'PAGE_CONFLICT') {
            const overschrijven = confirm(
                `"${currentPageName}" is op de server gewijzigd nadat jij hem opende.\n\n` +
                `Waarschijnlijk staat er nog een tabblad open, of heeft iemand anders bewerkt.\n\n` +
                `OK  = jouw versie doorzetten en de serverversie overschrijven\n` +
                `Annuleren = niets doen (bekijk eerst 🕘 Versies)`
            );
            if (overschrijven) {
                try {
                    await savePageContent(currentPageName, saveCallback(), { force: true });
                    clearSelection();
                    setState('isDirty', false);
                    showSaveSuccess();
                    log('✅ Opgeslagen na conflictbevestiging', 'info');
                    return;
                } catch (e2) {
                    showSaveError(e2.message);
                    alert(`Opslaan mislukt:\n\n${e2.message}`);
                    return;
                }
            }
            showSaveMessage('Niet opgeslagen', '#aa6600');
            return;
        }

        // Toon de échte reden, niet alleen "Error!". De gebruiker moet weten
        // of het om een netwerkfout, een conflict of een blokkade gaat.
        showSaveError(error.message);
        alert(`Opslaan mislukt:\n\n${error.message}\n\nJe werk staat nog in de editor — probeer het opnieuw.`);
    }
}

/**
 * Handle page selector change
 */
async function handlePageChange(event) {
    const newPage = event.target.value;

    if (newPage === currentPageName) return;

    // Niet-opgeslagen werk beschermen: van pagina wisselen gooide je
    // bewerkingen eerder zonder enige melding weg.
    if (getState('isDirty')) {
        const doorgaan = confirm(
            `Je hebt niet-opgeslagen wijzigingen in "${currentPageName}".\n\n` +
            `Als je nu naar "${newPage}" gaat, ben je die kwijt.\n\n` +
            `Toch doorgaan?`
        );
        if (!doorgaan) {
            // Zet de dropdown terug op de pagina waar je mee bezig was
            event.target.value = currentPageName;
            log('↩️  Paginawissel geannuleerd — niet-opgeslagen werk behouden', 'info');
            return;
        }
    }

    log(`🔄 Switching editor to page: ${newPage}`, 'info');
    currentPageName = newPage;

    // Onthoud voor volgende editor-sessie
    try { localStorage.setItem(LAST_PAGE_KEY, newPage); } catch {}

    // Laad nieuwe page content in editor
    await loadEditorContent(newPage);

    log(`✅ Loaded page: ${newPage}`, 'info');
}

/**
 * Waarschuw bij het sluiten/herladen van het tabblad met onopgeslagen werk.
 */
function attachUnloadGuard() {
    if (window.__rdUnloadGuardAttached) return;
    window.__rdUnloadGuardAttached = true;
    window.addEventListener('beforeunload', (e) => {
        if (getState('isDirty')) {
            e.preventDefault();
            e.returnValue = '';
            return '';
        }
    });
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
 * Show save error feedback — met de échte reden, niet alleen "Error!".
 */
function showSaveError(reason) {
    const kort = String(reason || 'onbekende fout').replace(/\s+/g, ' ').slice(0, 60);
    showSaveMessage(`✗ ${kort}`, '#aa0000', 6000);
}

/**
 * Toon een tijdelijke melding op de opslaan-knop.
 */
function showSaveMessage(text, background, duur = 3000) {
    const saveButton = $('#save-content');
    if (!saveButton) return;
    if (!saveButton.dataset.originalText) {
        saveButton.dataset.originalText = saveButton.textContent;
    }
    const originalText = saveButton.dataset.originalText;
    saveButton.textContent = text;
    saveButton.style.background = background;
    saveButton.title = text;
    clearTimeout(saveButton._rdMsgTimer);
    saveButton._rdMsgTimer = setTimeout(() => {
        saveButton.textContent = originalText;
        saveButton.style.background = '';
        saveButton.title = '';
    }, duur);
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
