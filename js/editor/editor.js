/**
 * Editor Module
 * 
 * Main editor logic - integreert GrapesJS:
 * - Editor initialisatie
 * - Content management
 * - Save/load functionaliteit
 */

import { log } from '../utils/helpers.js';
import { $, hide } from '../utils/dom.js';
import { loadPageContent, renamePage } from '../core/api.js';
import { setState } from '../core/app.js';
import { initToolbar, getCurrentPageName } from './toolbar.js';
import { clearSelection } from './selection.js';

let editorInstance = null;
let isInitialized = false;

/**
 * Initialiseer GrapesJS editor
 */
export async function initEditor() {
    if (isInitialized) {
        log('Editor already initialized', 'warn');
        return editorInstance;
    }
    
    // Check of GrapesJS beschikbaar is
    if (typeof grapesjs === 'undefined') {
        log('GrapesJS not loaded!', 'error');
        return null;
    }
    
    log('Initializing GrapesJS editor...', 'info');
    
    try {
        // Hide loading message
        const loadingEl = $('#editor-loading');
        if (loadingEl) hide(loadingEl);
        
        // Initialiseer GrapesJS met VOLLEDIGE config
        editorInstance = grapesjs.init({
            container: '#gjs',
            height: '100vh',
            width: 'auto',
            storageManager: false,  // We gebruiken eigen save/load
            
            // UndoManager: selectie NIET als undo-actie registreren, anders
            // moet je na veel klikken onnodig vaak Ctrl+Z drukken om een
            // échte wijziging terug te draaien.
            undoManager: {
                trackSelection: false
            },
            
            // Canvas styling — voegt eigen stylesheet toe aan het canvas iframe
            // zodat drop-zones duidelijk oplichten bij drag-over.
            canvas: {
                styles: [
                    '/style.css'
                ],
                scripts: []
            }
        });
        
        // Extra CSS in het canvas iframe om drop-zones in kolommen duidelijk
        // zichtbaar te maken tijdens drag-drop. GrapesJS's default hover
        // indicator is te subtiel — dit maakt 't voor de gebruiker veel
        // makkelijker om iets IN een kolom te droppen i.p.v. ernaast.
        editorInstance.on('load', () => {
            try {
                const doc = editorInstance.Canvas.getDocument();
                if (!doc) return;
                const style = doc.createElement('style');
                style.id = 'rd-drop-helpers';
                style.textContent = `
                    /* Container-achtige elementen krijgen een subtiele outline
                       zodat je drop-targets ziet, zonder te schreeuwen. */
                    div[data-gjs-type]:empty {
                        min-height: 30px;
                        outline: 1px dashed rgba(255,255,255,0.15);
                    }
                    /* Bij drag-over licht de drop-target fel op. GrapesJS zet
                       deze class op het element waar je boven zweeft. */
                    .gjs-plh-is-active,
                    .gjs-dashed *[data-gjs-type]:hover {
                        outline: 2px solid #ff3333 !important;
                        outline-offset: -2px;
                        background: rgba(255, 51, 51, 0.08) !important;
                    }
                    /* Kolom-achtige divs krijgen altijd een zichtbare rand
                       in edit-modus zodat je weet WAAR de kolommen zijn. */
                    .gjs-selected,
                    .gjs-hovered {
                        outline: 2px solid #ff3333 !important;
                        outline-offset: 0;
                    }
                `;
                doc.head.appendChild(style);
            } catch (e) {
                log('drop-helper css inject failed: ' + e.message, 'warn');
            }
        });
        
        // Maak ALLE componenten (incl. wrapper en GrapesJS 'Default' nodes)
        // volledig bewerkbaar: verwijderbaar, sleepbaar, kopieerbaar.
        // Dit voorkomt dat je vast komt te zitten met niet-verwijderbare lagen.
        // Tags die écht containers zijn en dus andere componenten mogen bevatten.
        // Alle andere tags (p, h1-6, span, a, img, button, strong, em, li, td, ...)
        // krijgen droppable: false zodat drag-drops niet IN tekst genest worden,
        // maar netjes ernaast/eronder in de omliggende container landen.
        const DROPPABLE_TAGS = new Set([
            'div', 'section', 'main', 'article', 'aside', 'nav', 'header', 'footer',
            'ul', 'ol', 'form', 'body'
        ]);
        
        const unlockComponent = (comp) => {
            if (!comp || typeof comp.set !== 'function') return;
            const tag = (comp.get && comp.get('tagName') || '').toLowerCase();
            const isContainer = DROPPABLE_TAGS.has(tag);
            comp.set({
                removable: true,
                draggable: true,
                droppable: isContainer,   // alleen containers accepteren children
                copyable: true,
                selectable: true,
                hoverable: true,
                editable: true,
                highlightable: true,
                badgable: true,
                stylable: true,
                propagate: false,
                locked: false,
            });
            // Recurse
            const children = comp.components && comp.components();
            if (children && children.forEach) {
                children.forEach(unlockComponent);
            }
        };
        
        const unlockAll = () => {
            try {
                const wrapper = editorInstance.getWrapper && editorInstance.getWrapper();
                if (wrapper) unlockComponent(wrapper);
            } catch (e) {
                log('unlockAll error: ' + e.message, 'warn');
            }
        };
        
        // Run bij init
        editorInstance.on('load', unlockAll);
        // Run wanneer er nieuwe componenten bijkomen (bv. via blocks of paste)
        editorInstance.on('component:add', (comp) => unlockComponent(comp));
        // Run na elke setComponents (bv. tijdens loadEditorContent)
        editorInstance.on('component:mount', (comp) => unlockComponent(comp));
        
        // Expose voor handmatige call vanuit loadEditorContent
        editorInstance._unlockAllComponents = unlockAll;
        
        // === Component toolbar extras ===
        // Voegt knoppen toe aan de mini-toolbar die boven een geselecteerd
        // component verschijnt. Dit omzeilt de soms onpraktische drag-drop:
        //   ⬆ = haal component uit zijn parent (plaats na de parent, één niveau omhoog)
        //   ↑ = verplaats omhoog tussen siblings
        //   ↓ = verplaats omlaag tussen siblings
        //   ◉ = selecteer de parent (makkelijk door hiërarchie navigeren)
        editorInstance.Commands.add('comp-move-out', {
            run(ed) {
                const comp = ed.getSelected();
                if (!comp) return;
                const parent = comp.parent();
                if (!parent) return;
                const grand = parent.parent();
                if (!grand) { alert('Dit component zit al op het hoogste niveau.'); return; }
                const parentIdx = parent.index();
                comp.move(grand, { at: parentIdx + 1 });
                ed.select(comp);
            }
        });
        editorInstance.Commands.add('comp-move-up', {
            run(ed) {
                const comp = ed.getSelected();
                if (!comp) return;
                const parent = comp.parent();
                if (!parent) return;
                const idx = comp.index();
                if (idx <= 0) return;
                comp.move(parent, { at: idx - 1 });
                ed.select(comp);
            }
        });
        editorInstance.Commands.add('comp-move-down', {
            run(ed) {
                const comp = ed.getSelected();
                if (!comp) return;
                const parent = comp.parent();
                if (!parent) return;
                const idx = comp.index();
                const siblingCount = parent.components().length;
                if (idx >= siblingCount - 1) return;
                comp.move(parent, { at: idx + 2 }); // move(..., at: idx+2) want huidige wordt eerst verwijderd
                ed.select(comp);
            }
        });
        editorInstance.Commands.add('comp-select-parent', {
            run(ed) {
                const comp = ed.getSelected();
                if (!comp) return;
                const parent = comp.parent();
                if (parent) ed.select(parent);
            }
        });
        
        // === Component toolbar met bewegknoppen ===
        // Custom toolbar met onze move-commands, zodat je componenten tussen
        // kolommen kunt verplaatsen zonder drag-drop-gevecht.
        // "Edit" knop zet RTE direct aan (geen dubbel-klik nodig).
        //
        // Voor text-elementen (p, h1-6, span, a, li) laten we de toolbar weg
        // zodat 'ie niet boven de tekst hangt tijdens editen — je selecteert
        // dan eerst de parent container voor moves.
        const TEXT_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'a', 'li', 'strong', 'em', 'b', 'i']);
        
        const makeToolbar = (comp) => {
            const tag = (comp.get && comp.get('tagName') || '').toLowerCase();
            const isText = TEXT_TAGS.has(tag);
            const tb = [];
            
            // Parent selecteren (altijd nuttig — sneller naar container)
            tb.push({ attributes: { title: 'Selecteer parent', class: 'fa fa-level-up' }, command: 'comp-select-parent' });
            // Omhoog / omlaag binnen siblings
            tb.push({ attributes: { title: 'Omhoog', class: 'fa fa-arrow-up' }, command: 'comp-move-up' });
            tb.push({ attributes: { title: 'Omlaag', class: 'fa fa-arrow-down' }, command: 'comp-move-down' });
            // Uit parent halen (handig om uit een kolom te komen)
            tb.push({ attributes: { title: 'Uit parent', class: 'fa fa-sign-out' }, command: 'comp-move-out' });
            // Edit (alleen voor text) — zet RTE direct aan
            if (isText) {
                tb.push({ attributes: { title: 'Tekst bewerken', class: 'fa fa-pencil' }, command: 'tlb-edit-text' });
            }
            // Verwijderen
            tb.push({ attributes: { title: 'Verwijderen', class: 'fa fa-trash' }, command: 'tlb-delete' });
            
            return tb;
        };
        
        // Commando om direct RTE-modus aan te zetten op de huidige selectie
        editorInstance.Commands.add('tlb-edit-text', {
            run(ed) {
                const comp = ed.getSelected();
                if (!comp) return;
                ed.runCommand('core:component-text-edit', { component: comp });
            }
        });
        
        editorInstance.on('component:selected', (comp) => {
            if (!comp) return;
            comp.set('toolbar', makeToolbar(comp));
        });

        // === Markeer geselecteerde laag in het layers-panel ===
        // Strategie: match GrapesJS layer-rows met het geselecteerde component
        // via recursieve tree-walk, dan inline styles zetten (!important in CSS
        // wordt soms door GrapesJS overschreven).
        const RED_BG = '#cc0000';
        const RED_ACCENT = '#ff5555';

        const clearAllHighlights = () => {
            document.querySelectorAll('[data-rd-active="1"]').forEach(el => {
                el.removeAttribute('data-rd-active');
                el.style.removeProperty('background');
                el.style.removeProperty('background-color');
                el.style.removeProperty('color');
                el.style.removeProperty('box-shadow');
            });
        };

        const paintEl = (el) => {
            el.setAttribute('data-rd-active', '1');
            el.style.setProperty('background', RED_BG, 'important');
            el.style.setProperty('background-color', RED_BG, 'important');
            el.style.setProperty('color', '#fff', 'important');
        };

        const paintRow = (layerEl) => {
            if (!layerEl) return;
            // De titel-rij is de direct child .gjs-layer-item.
            const item = layerEl.querySelector(':scope > .gjs-layer-item');
            if (!item) {
                // Fallback: schilder layerEl zelf
                paintEl(layerEl);
                return;
            }
            paintEl(item);
            // Schilder álle descendants van item, maar SKIP .gjs-layer-children
            // (daar zitten sub-layers in die niet rood mogen worden).
            const walk = (el) => {
                for (const child of Array.from(el.children)) {
                    if (child.classList && child.classList.contains('gjs-layer-children')) continue;
                    paintEl(child);
                    walk(child);
                }
            };
            walk(item);
            item.style.setProperty('box-shadow', `inset 4px 0 0 ${RED_ACCENT}`, 'important');
        };

        // Recursief: loop door alle child-componenten en vind de layer-row
        // die correspondeert met `target`. We gebruiken de DOM-volgorde want
        // GrapesJS rendert layers in dezelfde volgorde als components.
        const findLayerRowForComponent = (target) => {
            const allRows = Array.from(document.querySelectorAll('.gjs-layer'));
            if (!allRows.length) return null;

            // Methode A: via backbone view op het DOM-element
            for (const row of allRows) {
                const keys = Object.keys(row);
                for (const k of keys) {
                    // Backbone patched eigenschappen
                    const val = row[k];
                    if (val && typeof val === 'object' && val.model === target) {
                        return row;
                    }
                }
            }

            // Methode B: bouw een mapping via tree-walk. De wrapper is de eerste
            // .gjs-layer. Z'n kinderen zijn in `.gjs-layer-children .gjs-layers`.
            const wrapper = editorInstance.getWrapper();
            const mapComponentToRow = new Map();

            const walk = (comp, rowEl) => {
                if (!comp || !rowEl) return;
                mapComponentToRow.set(comp, rowEl);
                const children = comp.components && comp.components();
                if (!children) return;
                const childrenContainer = rowEl.querySelector(':scope > .gjs-layer-children > .gjs-layers');
                if (!childrenContainer) return;
                const childRows = Array.from(childrenContainer.querySelectorAll(':scope > .gjs-layer'));
                children.forEach((child, i) => {
                    if (childRows[i]) walk(child, childRows[i]);
                });
            };

            // Root layer row = eerste .gjs-layer zonder .gjs-layer parent
            const rootRow = allRows.find(r => !r.parentElement.closest('.gjs-layer'));
            if (rootRow) walk(wrapper, rootRow);

            return mapComponentToRow.get(target) || null;
        };

        const highlightLayerRow = () => {
            try {
                clearAllHighlights();
                const sel = editorInstance.getSelected();
                if (!sel) return;
                const row = findLayerRowForComponent(sel);
                if (row) {
                    paintRow(row);
                } else {
                    console.warn('[rd-layer] Geen layer-row gevonden voor component', sel);
                }
            } catch (e) {
                console.warn('Layer highlight failed:', e);
            }
        };

        const scheduleLayerHighlight = () => {
            requestAnimationFrame(highlightLayerRow);
            setTimeout(highlightLayerRow, 100);
            setTimeout(highlightLayerRow, 300);
        };

        editorInstance.on('component:selected', scheduleLayerHighlight);
        editorInstance.on('component:deselected', clearAllHighlights);
        // NIET op component:update — dat firet tijdens text-editen per keystroke
        // en zou de RTE-mode kunnen onderbreken. De MutationObserver hieronder
        // vangt DOM-veranderingen in het layers-panel zelf.
        editorInstance.on('component:add', scheduleLayerHighlight);
        editorInstance.on('component:remove', scheduleLayerHighlight);

        // MutationObserver: herhighlight bij elke DOM-verandering in het
        // layers-panel (bv. expand/collapse, her-render). We gebruiken een
        // flag om te voorkomen dat onze eigen paint-acties de observer in
        // een infinite loop brengen.
        let isPainting = false;
        const origHighlight = highlightLayerRow;
        const guardedHighlight = () => {
            if (isPainting) return;
            isPainting = true;
            try { origHighlight(); } finally {
                // pas in next tick flag resetten zodat de observer mutations
                // van deze paint al gepasseerd zijn.
                setTimeout(() => { isPainting = false; }, 0);
            }
        };
        // Overschrijf de scheduled versie zodat álle callers door de guard gaan
        const guardedSchedule = () => {
            requestAnimationFrame(guardedHighlight);
            setTimeout(guardedHighlight, 100);
        };

        const setupLayersObserver = () => {
            const layersPanel = document.querySelector('.gjs-layers') ||
                                document.querySelector('.gjs-pn-views-container');
            if (!layersPanel) {
                setTimeout(setupLayersObserver, 500);
                return;
            }
            const obs = new MutationObserver((mutations) => {
                // Negeer mutations die alleen onze eigen inline styles / attr
                // aanpassen — anders endless loop
                if (isPainting) return;
                const relevant = mutations.some(m => {
                    if (m.type === 'attributes' &&
                        (m.attributeName === 'style' || m.attributeName === 'data-rd-active')) {
                        return false;
                    }
                    return true;
                });
                if (!relevant) return;
                clearTimeout(setupLayersObserver._t);
                setupLayersObserver._t = setTimeout(guardedHighlight, 50);
            });
            obs.observe(layersPanel, { childList: true, subtree: true });
        };
        editorInstance.on('load', setupLayersObserver);
        editorInstance.on('load', guardedSchedule);

        // === Canvas selection alignment fix ===
        // GrapesJS's selectie-overlay (de blauwe rand om het geselecteerde
        // component) raakt uit sync met de echte posities als het iframe
        // scrollt, als fonts async laden, of als de content van hoogte
        // verandert. editor.Canvas.refresh() herberekent de offsets.
        const refreshCanvas = () => {
            try {
                if (editorInstance.Canvas && editorInstance.Canvas.refresh) {
                    editorInstance.Canvas.refresh();
                } else if (editorInstance.refresh) {
                    editorInstance.refresh();
                }
            } catch {}
        };

        editorInstance.on('load', () => {
            refreshCanvas();

            // Iframe scroll / resize: herberekenen
            const frame = document.querySelector('.gjs-frame');
            if (frame && frame.contentWindow) {
                frame.contentWindow.addEventListener('scroll', refreshCanvas, { passive: true });
                frame.contentWindow.addEventListener('resize', refreshCanvas);
                // Wanneer webfonts laden verandert de layout-hoogte
                const doc = frame.contentDocument;
                if (doc && doc.fonts && doc.fonts.ready) {
                    doc.fonts.ready.then(refreshCanvas);
                }
            }
            window.addEventListener('resize', refreshCanvas);

            // Extra refresh na content-load (fonts, images)
            setTimeout(refreshCanvas, 100);
            setTimeout(refreshCanvas, 500);
            setTimeout(refreshCanvas, 1500);
        });

        // Alleen refreshen bij structuurwijzigingen (add/remove), NIET bij
        // selected of update — die firen tijdens tekst-editen per keystroke
        // en onderbreken dan de RTE-mode.
        editorInstance.on('component:add', refreshCanvas);
        editorInstance.on('component:remove', refreshCanvas);
        
        // Voeg blocks toe — volgorde in 'Basic': Titel, Text, Section, Image, Button
        editorInstance.BlockManager.add('titel', {
            label: 'Titel',
            content: '<h2 style="font-size:25pt;font-weight:bold;">Titel</h2>',
            category: 'Basic',
            media: '<div style="font-size:32px;font-weight:bold;line-height:1;">T</div>',
            attributes: { title: 'Voeg een vette titel (25pt) toe' }
        });

        editorInstance.BlockManager.add('text', {
            label: 'Text',
            content: '<p>Double click to edit text</p>',
            category: 'Basic'
        });

        editorInstance.BlockManager.add('section', {
            label: 'Section',
            content: '<section style="padding:40px;"><h2>Section</h2><p>Text...</p></section>',
            category: 'Basic'
        });

        editorInstance.BlockManager.add('image', {
            label: 'Image',
            content: '<img src="https://via.placeholder.com/300" style="max-width:100%;"/>',
            category: 'Basic'
        });
        
        // BUTTON block → gebruikt <a class="rd-btn"> zodat GrapesJS
        // automatisch de href-trait toont in het Settings-paneel rechts
        // (GrapesJS herkent <a> als link-component met href/target traits).
        // Styling staat in style.css (.rd-btn) en is identiek op editor-
        // canvas én live site.
        editorInstance.BlockManager.add('button', {
            label: 'Button',
            content: {
                type: 'link',
                classes: ['rd-btn'],
                attributes: { href: '#' },
                components: [{ type: 'textnode', content: 'Knop' }],
                // Expliciet extra traits zodat deze altijd zichtbaar zijn
                // in het rechter Settings-paneel wanneer je de knop selecteert.
                traits: [
                    { type: 'text', name: 'href', label: 'Link (URL)', placeholder: '#pagina of https://…' },
                    { type: 'select', name: 'target', label: 'Openen in',
                      options: [
                        { value: '', name: 'Zelfde tab' },
                        { value: '_blank', name: 'Nieuwe tab' }
                      ]
                    },
                    { type: 'text', name: 'title', label: 'Tooltip' }
                ]
            },
            category: 'Basic',
            media: '<div style="font-size:16px;padding:4px 10px;border:1px solid #ff0000;border-radius:4px;background:rgba(255,0,0,0.3);color:#fff;">Knop</div>',
            attributes: { title: 'Voeg een knop met link toe (stylen via class rd-btn)' }
        });
        
        editorInstance.BlockManager.add('2-columns', {
            label: '2 Col',
            content: '<div class="my-grid"><div><p>Kolom 1</p></div><div><p>Kolom 2</p></div></div>',
            category: 'Layout'
        });
        
        editorInstance.BlockManager.add('3-columns', {
            label: '3 Col',
            content: '<div class="my-grid-3"><div><p>Kolom 1</p></div><div><p>Kolom 2</p></div><div><p>Kolom 3</p></div></div>',
            category: 'Layout'
        });
        
        // Helper functie voor file browser
        function insertAtCursor(content) {
            const sel = editorInstance.getSelected();
            if (sel && sel.components) {
                sel.append(content);
            } else {
                editorInstance.getWrapper().append(content);
            }
        }
        
        /**
         * Toon een URL-invoer dialog. Gebruikt browser prompt() als fallback
         * zodat het altijd werkt, ongeacht z-index problemen.
         */
        const showLinkPopover = (callback) => {
            // Probeer eerst met een custom popover
            const popover = document.createElement('div');
            popover.id = 'link-popover';
            popover.style.cssText = [
                'position:fixed', 'top:50%', 'left:50%', 'transform:translate(-50%, -50%)',
                'z-index:999999999', 'background:#1a0000', 'border:3px solid #ff3333',
                'border-radius:12px', 'padding:20px', 'display:flex', 'flex-direction:column',
                'gap:12px', 'box-shadow:0 0 0 9999px rgba(0,0,0,0.8), 0 8px 32px rgba(255,0,0,0.6)',
                'font-family:monospace', 'min-width:400px', 'max-width:90vw'
            ].join(';');
            
            const title = document.createElement('div');
            title.textContent = '🔗 Link URL invoeren';
            title.style.cssText = 'color:#ff6666;font-weight:bold;font-size:1.1rem;';
            
            const hint = document.createElement('div');
            hint.textContent = 'Interne link: #projects  |  Externe link: https://www.klispoel.nl/';
            hint.style.cssText = 'color:#aaa;font-size:0.8rem;';
            
            const input = document.createElement('input');
            input.type = 'text';
            input.placeholder = 'https://... of #pagina-naam';
            input.style.cssText = [
                'background:#000', 'color:#fff', 'border:2px solid #ff3333',
                'border-radius:6px', 'padding:10px 12px', 'font-size:1rem', 'outline:none',
                'font-family:monospace', 'width:100%', 'box-sizing:border-box'
            ].join(';');
            
            const buttons = document.createElement('div');
            buttons.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;';
            
            const ok = document.createElement('button');
            ok.textContent = '✓ OK';
            ok.style.cssText = 'background:#cc0000;color:#fff;border:none;border-radius:6px;padding:8px 16px;cursor:pointer;font-size:1rem;font-weight:bold;';
            
            const cancel = document.createElement('button');
            cancel.textContent = '✕ Annuleren';
            cancel.style.cssText = 'background:transparent;color:#aaa;border:2px solid #555;border-radius:6px;padding:8px 16px;cursor:pointer;font-size:1rem;';
            
            const close = (url) => { 
                try { popover.remove(); } catch {}
                callback(url || null); 
            };
            
            ok.addEventListener('click', () => close(input.value.trim()));
            cancel.addEventListener('click', () => close(null));
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') close(input.value.trim());
                if (e.key === 'Escape') close(null);
            });
            
            buttons.append(cancel, ok);
            popover.append(title, hint, input, buttons);
            document.body.appendChild(popover);
            
            // Focus input en zorg dat het zichtbaar is
            setTimeout(() => {
                try {
                    input.focus();
                    input.select();
                } catch {}
            }, 50);
            
            log('Link popover shown', 'info');
        };
        
        /**
         * Onthoud de laatste tekst-selectie van de iframe zodat we 'm kunnen
         * herstellen nadat een knop in de host-toolbar is geklikt (die kliks
         * blurren de iframe en wissen de selectie anders).
         */
        let savedSelectionRange = null;
        const trackIframeSelection = () => {
            const iframe = document.querySelector('.gjs-frame');
            const win = iframe && iframe.contentWindow;
            const sel = win && win.getSelection();
            if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
                savedSelectionRange = sel.getRangeAt(0).cloneRange();
            }
        };
        // Track continu (op elke interactie binnen iframe)
        editorInstance.on('load', () => {
            const iframe = document.querySelector('.gjs-frame');
            const doc = iframe && iframe.contentDocument;
            if (doc) {
                doc.addEventListener('selectionchange', trackIframeSelection);
                doc.addEventListener('mouseup', trackIframeSelection);
                doc.addEventListener('keyup', trackIframeSelection);
            }
        });
        
        /**
         * Toon altijd de URL-invoer popover. Pas daarna de link toe op:
         *  1. een bestaande tekst-selectie in de iframe (execCommand createLink)
         *  2. een geselecteerd GrapesJS component (addAttributes href)
         * De popover verschijnt altijd, ongeacht of er al iets geselecteerd is.
         */
        const insertLinkOnSelection = () => {
            const iframe = document.querySelector('.gjs-frame');
            const doc = iframe && iframe.contentDocument;
            const win = iframe && iframe.contentWindow;
            if (!doc || !win) {
                log('Editor iframe niet beschikbaar.', 'warn');
                return;
            }
            
            // Snapshot de huidige tekst-selectie vóórdat de popover focus steelt
            let sel = win.getSelection();
            if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
                savedSelectionRange = sel.getRangeAt(0).cloneRange();
            }
            
            // Als er geen live selectie is maar wel een opgeslagen range, herstel die alvast
            if ((!sel || sel.isCollapsed) && savedSelectionRange) {
                try {
                    iframe.contentWindow.focus();
                    sel = win.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(savedSelectionRange);
                } catch {}
            }
            
            // Als er een GrapesJS component geselecteerd is maar geen tekst-selectie,
            // selecteer programmatisch alle inhoud zodat execCommand iets te wrappen heeft
            if (!sel || sel.isCollapsed || !sel.toString().trim()) {
                const gjsComp = editorInstance.getSelected && editorInstance.getSelected();
                const el = gjsComp && gjsComp.getEl && gjsComp.getEl();
                if (el) {
                    try {
                        iframe.contentWindow.focus();
                        const range = doc.createRange();
                        range.selectNodeContents(el);
                        sel = win.getSelection();
                        sel.removeAllRanges();
                        sel.addRange(range);
                        savedSelectionRange = range.cloneRange();
                    } catch {}
                }
            }
            
            // Toon ALTIJD de URL-popover — gebruiker moet altijd een invoervenster krijgen
            showLinkPopover((url) => {
                if (!url) {
                    log('Link cancelled', 'info');
                    return;
                }
                
                log(`Creating link with URL: ${url}`, 'info');
                
                const isInternal = (() => {
                    if (url.startsWith('#')) return true;
                    try {
                        const u = new URL(url, window.location.href);
                        return u.origin === window.location.origin;
                    } catch { return false; }
                })();
                
                log(`Link type: ${isInternal ? 'internal' : 'external'}`, 'info');
                
                // Geval 1: GrapesJS component geselecteerd → wrap in <a> component
                const gjsComp = editorInstance.getSelected && editorInstance.getSelected();
                if (gjsComp && gjsComp.getName && gjsComp.getName() !== 'a') {
                    try {
                        log('Wrapping GrapesJS component in link', 'info');
                        
                        // Maak een nieuwe <a> component
                        const linkAttrs = isInternal
                            ? { href: url }
                            : { href: url, target: '_blank', rel: 'noopener noreferrer' };
                        
                        const linkComp = editorInstance.DomComponents.addComponent({
                            tagName: 'a',
                            attributes: linkAttrs,
                            style: { display: 'inline' }
                        });
                        
                        // Verplaats de inhoud van het geselecteerde component naar de link
                        const parent = gjsComp.parent();
                        if (parent) {
                            const idx = parent.components().indexOf(gjsComp);
                            gjsComp.remove();
                            linkComp.append(gjsComp);
                            parent.components().add(linkComp, { at: idx });
                            editorInstance.select(linkComp);
                            log('✅ Component wrapped in link', 'info');
                            return;
                        }
                    } catch (e) {
                        log('⚠️ Component wrapping failed: ' + e.message, 'warn');
                    }
                }
                
                // Geval 2: Direct <a> component → update attributes
                if (gjsComp && gjsComp.getName && gjsComp.getName() === 'a') {
                    try {
                        log('Updating existing link component', 'info');
                        const attrs = isInternal
                            ? { href: url }
                            : { href: url, target: '_blank', rel: 'noopener noreferrer' };
                        gjsComp.addAttributes(attrs);
                        log('✅ Link attributes updated', 'info');
                        return;
                    } catch (e) {
                        log('⚠️ Link update failed: ' + e.message, 'warn');
                    }
                }
                
                // Geval 3: Tekst-selectie in iframe → gebruik execCommand
                if (savedSelectionRange) {
                    try {
                        log('Applying link to text selection via execCommand', 'info');
                        iframe.contentWindow.focus();
                        const s = win.getSelection();
                        s.removeAllRanges();
                        s.addRange(savedSelectionRange);
                        
                        // execCommand createLink
                        const result = doc.execCommand('createLink', false, url);
                        log(`execCommand createLink result: ${result}`, 'info');
                        
                        // Externe links: voeg target + rel toe
                        if (!isInternal) {
                            const selector = `a[href="${url.replace(/"/g, '\\"')}"]`;
                            const links = doc.querySelectorAll(selector);
                            log(`Found ${links.length} links with href="${url}"`, 'info');
                            links.forEach(a => {
                                if (!a.hasAttribute('target')) {
                                    a.setAttribute('target', '_blank');
                                    a.setAttribute('rel', 'noopener noreferrer');
                                    log('Added target="_blank" and rel to external link', 'info');
                                }
                            });
                        }
                        
                        savedSelectionRange = null;
                        log('✅ Link created successfully', 'info');
                        return;
                    } catch (e) {
                        log('❌ execCommand createLink failed: ' + e.message, 'error');
                    }
                }
                
                // Geval 4: Fallback - maak een nieuwe link-component met placeholder
                try {
                    log('Creating new link component as fallback', 'info');
                    const linkAttrs = isInternal
                        ? { href: url }
                        : { href: url, target: '_blank', rel: 'noopener noreferrer' };
                    
                    const linkComp = editorInstance.DomComponents.addComponent({
                        tagName: 'a',
                        content: 'Link',
                        attributes: linkAttrs,
                        style: { display: 'inline', color: '#ff6666', textDecoration: 'underline' }
                    });
                    
                    // Voeg toe aan wrapper
                    const wrapper = editorInstance.getWrapper();
                    if (wrapper) {
                        wrapper.append(linkComp);
                        editorInstance.select(linkComp);
                        log('✅ New link component created', 'info');
                        return;
                    }
                } catch (e) {
                    log('⚠️ Fallback link creation failed: ' + e.message, 'warn');
                }
                
                // Laatste resort: alert
                log('❌ Could not create link', 'error');
                alert('❌ Kon link niet maken.\n\nProbeer:\n1. Dubbelklik op een tekstblok\n2. Selecteer tekst\n3. Klik LINK\n4. Voer URL in');
            });
        };
        
        // LINK button in het Panels 'options' panel.
        editorInstance.Panels.addButton('options', {
            id: 'smart-link-btn',
            label: '🔗 LINK',
            command: 'insert-link-on-selection',
            attributes: { title: 'Wrap geselecteerde tekst in een link (selecteer tekst binnen een tekstblok)' }
        });
        editorInstance.Commands.add('insert-link-on-selection', {
            run() { insertLinkOnSelection(); }
        });
        
        // Voeg mousedown handler toe aan de LINK-knop zodat klikken géén focus
        // steelt van de iframe (anders wordt de tekst-selectie gewist voordat
        // de command runt). Run na editor-load omdat de button pas dan bestaat.
        editorInstance.on('load', () => {
            const tryAttach = () => {
                // Zoek de LINK-knop op verschillende manieren
                let btn = document.querySelector('[id="smart-link-btn"]');
                if (!btn) btn = document.querySelector('.gjs-pn-btn[id*="link"]');
                if (!btn) btn = document.querySelector('[title*="Wrap geselecteerde"]');
                if (!btn) {
                    // Zoek in alle buttons naar de 🔗 emoji
                    const allBtns = document.querySelectorAll('.gjs-pn-btn');
                    for (const b of allBtns) {
                        if (b.textContent.includes('🔗') || b.textContent.includes('LINK')) {
                            btn = b;
                            break;
                        }
                    }
                }
                if (!btn) return false;
                
                btn.addEventListener('mousedown', (e) => {
                    // Snapshot selectie NU (voordat klik focus steelt)
                    trackIframeSelection();
                    e.preventDefault(); // voorkom blur van iframe
                });
                log('✅ LINK button mousedown handler attached', 'info');
                return true;
            };
            if (!tryAttach()) setTimeout(tryAttach, 300);
        });
        
        // Inline RTE link-actie: verschijnt in de tekstbewerk toolbar wanneer
        // je dubbel-klikt op een tekst-component. Gebruikt dezelfde helper.
        try {
            editorInstance.RichTextEditor.add('link', {
                icon: '🔗',
                attributes: { title: 'Wrap selectie in link' },
                result: () => insertLinkOnSelection()
            });
            log('✅ RTE link action registered', 'info');
        } catch (e) {
            log('⚠️ Could not add RTE link action: ' + e.message, 'warn');
        }
        
        // FILES button
        editorInstance.Panels.addButton('options', {
            id: 'file-browser',
            label: 'FILES',
            command: async () => {
                const [imgFiles, swfFiles] = await Promise.all([
                    fetch('/api/files').then(r => r.json()).catch(() => []),
                    fetch('/api/swf').then(r => r.json()).catch(() => [])
                ]);
                const all = [
                    ...imgFiles.map(f => ({ path: f, label: f.split('/').pop(), isSwf: false })),
                    ...swfFiles.map(f => ({ path: `/Games/${f}`, label: f.split('/').pop(), isSwf: true }))
                ];
                if (!all.length) { alert('Geen bestanden gevonden.'); return; }
                
                const overlay = document.createElement('div');
                overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:99998;';
                
                const modal = document.createElement('div');
                modal.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#1a1a1a;border:1px solid rgba(255,255,255,0.15);border-radius:8px;padding:20px;z-index:99999;width:380px;max-width:90vw;max-height:70vh;display:flex;flex-direction:column;gap:10px;';
                
                const header = document.createElement('div');
                header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;flex-shrink:0;';
                const modalTitle = document.createElement('strong');
                modalTitle.textContent = 'Bestanden';
                modalTitle.style.color = '#fff';
                const closeBtn = document.createElement('button');
                closeBtn.textContent = '✕';
                closeBtn.style.cssText = 'background:none;border:none;color:#fff;cursor:pointer;font-size:1rem;';
                closeBtn.onclick = () => overlay.remove();
                header.appendChild(modalTitle);
                header.appendChild(closeBtn);
                
                const fileList = document.createElement('div');
                fileList.style.cssText = 'overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:4px;';
                
                all.forEach(({ path, label, isSwf }) => {
                    const item = document.createElement('div');
                    item.style.cssText = 'padding:6px 10px;cursor:pointer;border-radius:4px;color:#fff;font-size:0.85rem;background:rgba(255,255,255,0.05);word-break:break-all;';
                    item.textContent = (isSwf ? '🎮 ' : '🖼 ') + label;
                    item.onmouseenter = () => { item.style.background = 'rgba(255,0,0,0.2)'; };
                    item.onmouseleave = () => { item.style.background = 'rgba(255,255,255,0.05)'; };
                    item.onclick = () => {
                        if (path.endsWith('.swf')) {
                            insertAtCursor(`<embed src="${path}" width="600" height="400">`);
                        } else {
                            insertAtCursor(`<img src="${path}" />`);
                        }
                        overlay.remove();
                    };
                    fileList.appendChild(item);
                });
                
                modal.appendChild(header);
                modal.appendChild(fileList);
                overlay.appendChild(modal);
                overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
                document.body.appendChild(overlay);
            }
        });
        
        // Smart link command
        editorInstance.Commands.add('smart-link', {
            run(editor) {
                const selected = editor.getSelected();
                if (!selected) { alert('Selecteer eerst iets'); return; }
                const url = prompt('Enter URL');
                if (!url) return;
                
                // Bepaal of het een interne link is (hash of zelfde origin).
                // Interne links mogen geen target="_blank" krijgen, anders
                // openen ze in een nieuwe tab i.p.v. binnen de SPA.
                const isInternal = (() => {
                    if (url.startsWith('#')) return true;
                    try {
                        const u = new URL(url, window.location.href);
                        return u.origin === window.location.origin;
                    } catch {
                        return false;
                    }
                })();
                
                const linkAttrs = isInternal
                    ? { href: url }
                    : { href: url, target: '_blank', rel: 'noopener noreferrer' };
                
                if (selected.getName() === 'a') {
                    selected.addAttributes(linkAttrs);
                    return;
                }
                
                const style = selected.getStyle();
                const link = editor.DomComponents.addComponent({
                    tagName: 'a',
                    attributes: linkAttrs,
                    style: { display: 'inline-block', width: 'auto' }
                });
                
                const parent = selected.parent();
                if (!parent) return;
                const idx = parent.components().indexOf(selected);
                selected.remove();
                link.append(selected);
                parent.components().add(link, { at: idx });
            }
        });
        
        // Fix canvas achtergrond + force responsive grid in device preview.
        // Binnen de iframe wint specificiteit soms van /style.css; daarom
        // injecteren we hier expliciete !important regels zodat .my-grid(-3)
        // in mobile/tablet device-preview écht stacken.
        setTimeout(() => {
            const iframe = document.querySelector('.gjs-frame');
            if (iframe && iframe.contentDocument) {
                // Zorg dat iframe een proper viewport-meta heeft, anders
                // evalueren media-queries (max-width) niet tegen de device-width.
                if (!iframe.contentDocument.querySelector('meta[name="viewport"]')) {
                    const meta = iframe.contentDocument.createElement('meta');
                    meta.name = 'viewport';
                    meta.content = 'width=device-width, initial-scale=1';
                    iframe.contentDocument.head.appendChild(meta);
                }
                
                const style = iframe.contentDocument.createElement('style');
                style.textContent = `
                    body {
                        background-color: #000000 !important;
                        color: #ffffff !important;
                        text-align: center !important;
                        font-family: Inter, sans-serif;
                    }
                    * {
                        color: inherit;
                    }
                    
                    /* Responsive grid: auto-fit op basis van container breedte,
                       werkt ook als media-queries in de iframe niet matchen.
                       min(260px, 100%) = wrapt naar 1 kolom wanneer container smaller is. */
                    .my-grid {
                        display: grid !important;
                        grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)) !important;
                        gap: 20px !important;
                    }
                    .my-grid-3 {
                        display: grid !important;
                        grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)) !important;
                        gap: 20px !important;
                    }
                    
                    /* Force 1 kolom op tablet/phone breedtes (iPad portrait en kleiner).
                       Matcht style.css breakpoint zodat editor-preview en live site
                       op dezelfde breedte stacken. */
                    @media (max-width: 768px) {
                        .my-grid,
                        .my-grid-3 {
                            grid-template-columns: 1fr !important;
                            flex-direction: column !important;
                        }
                    }
                `;
                iframe.contentDocument.head.appendChild(style);
                log('✅ Canvas styles injected (bg + responsive grid)', 'info');
                
                // Voeg click-handler toe aan iframe om links UIT TE SCHAKELEN:
                // Links zijn niet klikbaar in de editor, ze kunnen alleen bewerkt worden
                iframe.contentDocument.addEventListener('click', (e) => {
                    // Check of het een <a> tag is
                    const link = e.target.closest && e.target.closest('a[href]');
                    if (!link) {
                        // Niet op een link geklikt → laat GrapesJS het element selecteren
                        return;
                    }
                    
                    // LINKS ZIJN UIT IN DE EDITOR
                    e.preventDefault();
                    e.stopPropagation();
                    log(`🔗 Link click prevented in editor: ${link.getAttribute('href')}`, 'info');
                }, true);
                log('✅ Iframe link handler attached (links disabled in editor)', 'info');
            }
        }, 500);
        
        // Open blocks panel standaard (windows logo icon)
        setTimeout(() => {
            editorInstance.runCommand('open-blocks');
            log('✅ Blocks panel opened by default', 'info');
        }, 600);
        
        // ARROW UP/DOWN — selecteer de laag boven/onder de huidige selectie
        // in het DOM. Handig om snel door de layer-stack te scannen zonder
        // te moeten klikken. Werkt vanuit zowel de hoofd-pagina als het
        // canvas-iframe.
        //
        // ArrowUp   → vorig broertje, anders parent
        // ArrowDown → volgend broertje, anders eerste kind, anders niets
        //
        // Skipt input/textarea/contenteditable zodat je gewoon kan typen.
        function isTypingTarget(t) {
            if (!t) return false;
            const tag = (t.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
            if (t.isContentEditable) return true;
            return false;
        }
        
        function navigateLayer(direction) {
            const sel = editorInstance.getSelected();
            if (!sel) return;
            const parent = sel.parent && sel.parent();
            if (!parent) return;
            const siblings = parent.components();
            let idx = -1;
            siblings.each((c, i) => { if (c === sel) idx = i; });
            if (idx < 0) return;
            
            let target = null;
            if (direction === 'up') {
                target = siblings.at(idx - 1) || (parent.get('tagName') !== 'body' ? parent : null);
            } else {
                target = siblings.at(idx + 1);
                if (!target) {
                    const children = sel.components && sel.components();
                    if (children && children.length > 0) target = children.at(0);
                }
            }
            if (target) {
                editorInstance.select(target);
                try { target.view && target.view.el && target.view.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch {}
            }
        }
        
        function arrowKeyHandler(e) {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            if (e.ctrlKey || e.metaKey || e.altKey) return; // modifier-combo's vrijlaten
            if (isTypingTarget(e.target)) return;
            e.preventDefault();
            navigateLayer(e.key === 'ArrowUp' ? 'up' : 'down');
        }
        
        // Attach zowel op de hoofd-document als op het canvas-iframe
        document.addEventListener('keydown', arrowKeyHandler);
        editorInstance.on('load', () => {
            try {
                const iframeDoc = editorInstance.Canvas.getDocument();
                if (iframeDoc) iframeDoc.addEventListener('keydown', arrowKeyHandler);
            } catch (e) {
                log('arrow-key iframe attach failed: ' + e.message, 'warn');
            }
        });
        
        // ESC SLUIT ALLE EDITOR-POPUPS — GrapesJS gebruikt één Modal-module
        // voor álle pop-ups (Select Image/Asset Manager, Edit Code, custom
        // modals, etc). editor.Modal.close() sluit welke ook open staat.
        // Met capture-phase winnen we van andere Esc-handlers.
        function escClosesModalHandler(e) {
            if (e.key !== 'Escape') return;
            try {
                const modal = editorInstance.Modal;
                if (modal && typeof modal.isOpen === 'function' && modal.isOpen()) {
                    e.preventDefault();
                    e.stopPropagation();
                    modal.close();
                    log('⎋ GrapesJS modal closed via Esc', 'info');
                    return;
                }
                // Fallback: als iets in de DOM aanwezig is dat op een modal
                // lijkt (sommige pop-overs zitten niet in Modal), verberg 't.
                const openModal = document.querySelector('.gjs-mdl-dialog, .gjs-off-prv');
                if (openModal && openModal.offsetParent !== null) {
                    // Zoek de bijbehorende close-knop
                    const closeBtn = document.querySelector('.gjs-mdl-btn-close');
                    if (closeBtn) {
                        e.preventDefault();
                        e.stopPropagation();
                        closeBtn.click();
                        log('⎋ GrapesJS modal closed via fallback', 'info');
                    }
                }
            } catch (err) {
                log('esc-close handler error: ' + err.message, 'warn');
            }
        }
        
        // Capture-phase zodat we vóór andere listeners komen
        document.addEventListener('keydown', escClosesModalHandler, true);
        editorInstance.on('load', () => {
            try {
                const iframeDoc = editorInstance.Canvas.getDocument();
                if (iframeDoc) iframeDoc.addEventListener('keydown', escClosesModalHandler, true);
            } catch (e) {
                log('esc-close iframe attach failed: ' + e.message, 'warn');
            }
        });
        
        // AUTO-SELECT NA DELETE — wanneer een component verwijderd wordt,
        // selecteer meteen het voorgaande broertje (of het volgende, of de
        // parent) zodat je rap meerdere items achter elkaar kan deleten
        // zonder steeds opnieuw te hoeven klikken.
        //
        // We hooken op 'component:remove:before' om de broertjes-index nog
        // vóór de removal te pakken; de select gebeurt async (na dat de
        // removal écht verwerkt is door GrapesJS).
        editorInstance.on('component:remove:before', (comp) => {
            if (!comp || !comp.parent) return;
            try {
                const parent = comp.parent();
                if (!parent) return;
                const siblings = parent.components();
                // Index van het te verwijderen component
                let idx = -1;
                siblings.each((c, i) => { if (c === comp) idx = i; });
                if (idx < 0) return;
                
                // Voorkeur: vorig broertje → anders volgend → anders parent
                const prev = siblings.at(idx - 1);
                const next = siblings.at(idx + 1);
                const targetToSelect = prev || next || (parent.get('tagName') !== 'body' ? parent : null);
                
                if (targetToSelect) {
                    // Defer tot na de removal zodat GrapesJS intern niet
                    // in de war raakt.
                    setTimeout(() => {
                        try { editorInstance.select(targetToSelect); }
                        catch (e) { log('auto-select after delete failed: ' + e.message, 'warn'); }
                    }, 0);
                }
            } catch (e) {
                log('remove:before handler error: ' + e.message, 'warn');
            }
        });
        
        // Auto-open het Settings-paneel (traits) wanneer een link of knop
        // geselecteerd wordt, zodat het href-veld meteen zichtbaar is.
        // Voor alle andere componenten wordt dit niet geforceerd.
        editorInstance.on('component:selected', (comp) => {
            if (!comp) return;
            try {
                const tag = (comp.get && comp.get('tagName')) || '';
                const classes = (comp.getClasses && comp.getClasses()) || [];
                const isLink = tag === 'a' || tag === 'button' ||
                               (Array.isArray(classes) && classes.some(c => 
                                   (typeof c === 'string' ? c : c.get && c.get('name')) === 'rd-btn'));
                if (isLink) {
                    editorInstance.runCommand('open-tm');
                    log(`🔗 Auto-opened Settings panel for <${tag}>`, 'info');
                }
            } catch (e) {
                log('⚠️ component:selected handler failed: ' + e.message, 'warn');
            }
        });
        
        // Build menu editor UI (boven in editor)
        await buildMenuOrderUI();
        
        // Initialize toolbar met save callback
        initToolbar(() => getEditorContent());
        
        // Load initial content
        await loadEditorContent(getCurrentPageName());
        
        // Track changes
        editorInstance.on('change:changesCount', () => {
            setState('isDirty', true);
        });
        
        // === Layer visibility synchronisatie ===
        // Als een parent layer verborgen wordt, verberg ook alle children
        // Als een parent layer zichtbaar wordt, toon ook alle children
        const syncLayerVisibility = (component) => {
            if (!component) return;
            
            const isHidden = component.isHidden && component.isHidden();
            const children = component.components && component.components();
            
            if (children && children.forEach) {
                children.forEach(child => {
                    if (isHidden) {
                        // Parent is verborgen → verberg child
                        if (child.setHidden && !child.isHidden()) {
                            child.setHidden(true);
                        }
                    }
                    // Recursief ook children van children doen
                    syncLayerVisibility(child);
                });
            }
        };
        
        // Luister naar visibility changes
        editorInstance.on('component:update', (comp) => {
            // Check of hidden property is veranderd
            if (comp && comp.attributes && 'hidden' in comp.attributes) {
                syncLayerVisibility(comp);
                log(`🔄 Layer visibility synced for: ${comp.getName()}`, 'info');
            }
        });
        
        // Ook bij component add
        editorInstance.on('component:add', (comp) => {
            // Check of parent verborgen is
            const parent = comp.parent && comp.parent();
            if (parent && parent.isHidden && parent.isHidden()) {
                if (comp.setHidden && !comp.isHidden()) {
                    comp.setHidden(true);
                    log(`🔄 New component hidden because parent is hidden: ${comp.getName()}`, 'info');
                }
            }
        });
        
        isInitialized = true;
        setState('isEditorMode', true);
        
        log('Editor initialized successfully', 'info');
        
        return editorInstance;
        
    } catch (error) {
        log(`Editor initialization failed: ${error.message}`, 'error');
        return null;
    }
}

/**
 * Laad content in editor
 */
export async function loadEditorContent(pageName) {
    if (!editorInstance) {
        log('Editor not initialized', 'warn');
        return;
    }
    
    try {
        log(`Loading content into editor: ${pageName}`, 'info');
        
        const content = await loadPageContent(pageName);
        
        editorInstance.setComponents(content || '');
        
        // Maak alle (zojuist geladen) componenten verwijderbaar/sleepbaar
        if (typeof editorInstance._unlockAllComponents === 'function') {
            editorInstance._unlockAllComponents();
        }
        
        clearSelection();
        setState('isDirty', false);
        
    } catch (error) {
        log(`Failed to load content: ${error.message}`, 'error');
    }
}

/**
 * Haal content uit editor
 */
export function getEditorContent() {
    if (!editorInstance) {
        log('Editor not initialized', 'warn');
        return '';
    }

    // Zorg dat we altijd de Desktop (default) view serialiseren, zodat de
    // mobile/tablet preview-state van GrapesJS niet in de opgeslagen HTML lekt
    // (veroorzaakt anders dat cols 2/3 op de echte site stuk gaan).
    try {
        if (editorInstance.DeviceManager) {
            const current = editorInstance.getDevice && editorInstance.getDevice();
            if (current && current !== 'Desktop' && current !== 'desktop' && current !== '') {
                editorInstance.setDevice('');
                log(`↩️  Device reset to Desktop before save (was ${current})`, 'info');
            }
        }
    } catch (e) {
        log('Could not reset device: ' + e.message, 'warn');
    }

    // Deselecteer alles vóór serialisatie zodat er geen gjs-selected /
    // gjs-hovered klassen of selection-outlines in de opgeslagen HTML lekken
    // (die zouden anders als blauwe rand op de echte site achterblijven).
    try {
        editorInstance.select(null);
    } catch {}
    
    // Haal HTML direct uit GrapesJS iframe (zoals oude code)
    try {
        const iframe = document.querySelector('.gjs-frame');
        if (iframe && iframe.contentDocument) {
            const raw = iframe.contentDocument.body.innerHTML;
            const cleaned = stripGjsArtifacts(raw);
            log(`📝 Got HTML from iframe: ${raw.length} → ${cleaned.length} chars (stripped gjs artifacts)`, 'info');
            return cleaned;
        }
    } catch (e) {
        log('Could not get HTML from iframe, using getHtml()', 'warn');
    }

    // Fallback naar getHtml()
    return stripGjsArtifacts(editorInstance.getHtml());
}

/**
 * Verwijder GrapesJS-artefacten uit een HTML string.
 *
 * LET OP — dit werd eerder met losse regexes op de rúwe HTML-tekst gedaan.
 * Dat was kapot en beschadigde content bij élke save:
 *   - /(?:gjs|cmp)-[\w-]+/ sloeg ook toe binnen `data-gjs-type="text"`,
 *     wat `data-="text"` opleverde (honderden keren per pagina).
 *   - Dezelfde regex vrat stukken uit zíchtbare tekst: "de gjs-handleiding"
 *     werd "de".
 *   - In <style>-blokken werd `.gjs-selected` een kale `.`, wat ongeldige
 *     CSS is.
 * Daarom nu via de DOM-parser: die weet wat een attribuut is, wat een class
 * is en wat gewone tekst is, en raakt tekst dus nooit aan.
 */
export function stripGjsArtifacts(html) {
    if (typeof html !== 'string' || html === '') return html;

    try {
        const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
        const body = doc.body;

        // 1. <style>-blokken opschonen. GrapesJS injecteert eigen styling in het
        //    canvas; die hoort niet in de opgeslagen pagina. We gooien nooit een
        //    heel blok weg (op onze eigen drop-helper na) maar filteren regel
        //    voor regel — anders sneuvelt jouw eigen CSS die toevallig naast een
        //    editor-regel staat. Blijft er niets over, dan pas verdwijnt het blok.
        body.querySelectorAll('style').forEach(styleEl => {
            if (styleEl.id === 'rd-drop-helpers') {
                styleEl.remove();
                return;
            }
            styleEl.textContent = cleanCssBlock(styleEl.textContent || '');
            if (!styleEl.textContent.trim()) styleEl.remove();
        });

        // 2. Attributen en classes opschonen — per element, nooit op tekst.
        body.querySelectorAll('*').forEach(el => {
            for (const attr of [...el.attributes]) {
                // data-gjs-* en het beschadigde restant data-="..." weg
                if (/^data-gjs-/i.test(attr.name) || attr.name === 'data-') {
                    el.removeAttribute(attr.name);
                }
            }
            // draggable="true" is puur editor-gedrag
            if (el.getAttribute('draggable') === 'true') el.removeAttribute('draggable');

            if (el.classList && el.classList.length) {
                for (const cls of [...el.classList]) {
                    if (/^(?:gjs|cmp)-/.test(cls)) el.classList.remove(cls);
                }
                if (!el.classList.length) el.removeAttribute('class');
            }
        });

        return body.innerHTML;
    } catch (e) {
        // Parsen mislukt: liever de HTML ongewijzigd teruggeven dan hem
        // beschadigen. Een paar editor-classes te veel is oneindig veel
        // beter dan kapotte content.
        log('⚠️ stripGjsArtifacts kon de HTML niet parsen — content onbewerkt bewaard: ' + e.message, 'warn');
        return html;
    }
}

/**
 * Bepaal of één CSS-selector editor-rommel is en dus weg mag.
 */
function isJunkSelector(selector) {
    const s = (selector || '').trim();
    if (!s) return true;
    // Kale "." of "." gevolgd door iets — restschade van de oude stripper,
    // die `.gjs-selected` tot `.` reduceerde.
    if (s === '.' || /(^|[\s,>+~])\.(?=[\s,{]|$)/.test(s)) return true;
    // GrapesJS' eigen editor-selectors
    if (/\.gjs-|\bgjs-/.test(s)) return true;
    // Zowel het originele data-gjs-type als het beschadigde data- / data-=
    if (/\[data-gjs[-\]]/.test(s) || /\[data-\]/.test(s) || /\[data-=/.test(s)) return true;
    // Canvas-scrollbars van de editor
    if (/::-webkit-scrollbar/.test(s)) return true;
    // body{} in pagina-content kaapt de opmaak van de héle site
    if (/^body$/i.test(s)) return true;
    return false;
}

/**
 * Haal editor-only regels uit een CSS-blok, met behoud van de rest.
 *
 * Bewust een kleine parser in plaats van regexes over het hele blok: die
 * lieten resten staan zodra regels aan elkaar geplakt stonden, en konden
 * geldige CSS half opeten. Deze loopt regel voor regel en laat alles wat
 * niet herkenbaar van de editor is ongemoeid.
 */
export function cleanCssBlock(css) {
    if (typeof css !== 'string' || !css.trim()) return '';

    const out = [];
    let i = 0;
    while (i < css.length) {
        const open = css.indexOf('{', i);
        if (open === -1) break;

        const selector = css.slice(i, open).trim();

        // Bijpassende sluitaccolade zoeken (nesting van @media meetellen)
        let depth = 0, j = open, close = -1;
        for (; j < css.length; j++) {
            if (css[j] === '{') depth++;
            else if (css[j] === '}') {
                depth--;
                if (depth === 0) { close = j; break; }
            }
        }
        if (close === -1) break; // ongebalanceerd — rest laten vallen

        const bodyText = css.slice(open + 1, close);

        if (/^@(media|supports|layer)/i.test(selector)) {
            // At-rule: inhoud recursief opschonen, blok behouden als er iets overblijft
            const inner = cleanCssBlock(bodyText);
            if (inner) out.push(`${selector} {\n${inner}\n}`);
        } else {
            // Comma-gescheiden selectors los beoordelen
            const kept = selector.split(',').map(s => s.trim()).filter(s => s && !isJunkSelector(s));
            if (kept.length && bodyText.trim()) {
                out.push(`${kept.join(', ')} {${bodyText}}`);
            }
        }
        i = close + 1;
    }

    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Clear editor content
 */
export function clearEditor() {
    if (editorInstance) {
        editorInstance.setComponents('');
        clearSelection();
        setState('isDirty', false);
    }
}

/**
 * Destroy editor instance
 */
export function destroyEditor() {
    if (editorInstance) {
        editorInstance.destroy();
        editorInstance = null;
        isInitialized = false;
        setState('isEditorMode', false);
        log('Editor destroyed', 'info');
    }
}

/**
 * Get editor instance
 */
export function getEditor() {
    return editorInstance;
}

/**
 * Update het echte menu onderin de pagina
 */
function updateRealMenu(menuTree) {
    const menuList = document.querySelector('.side-menu .menu-list');
    if (!menuList) {
        log('❌ Menu list not found', 'error');
        return;
    }
    
    // Clear existing menu (behalve editor item)
    menuList.innerHTML = '';
    
    // Rebuild menu from tree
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
    
    // Add editor item terug (altijd laatste)
    const editorLi = document.createElement('li');
    const editorA = document.createElement('a');
    editorA.href = '#editor';
    editorA.className = 'menu-item';
    editorA.dataset.page = 'editor';
    editorA.dataset.title = 'Editor';
    editorA.textContent = 'Editor';
    editorLi.appendChild(editorA);
    menuList.appendChild(editorLi);
    
    log('✅ Real menu updated', 'info');
}

/**
 * Update submenu data in menu.js
 */
function updateSubmenuData(menuTree) {
    const submenuData = {};
    
    menuTree.forEach(item => {
        if (item.children && item.children.length > 0) {
            submenuData[item.id] = item.children.map(child => ({
                name: child.title,
                page: child.id
            }));
        }
    });
    
    // Import en update menu.js submenu data
    import('../components/menu.js').then(menuModule => {
        if (menuModule.setSubmenuData) {
            menuModule.setSubmenuData(submenuData);
            log('✅ Submenu data updated', 'info');
        }
    }).catch(err => {
        log('⚠️ Could not update submenu data: ' + err.message, 'warn');
    });
}

/**
 * Build Menu Order UI (Menu Structuur editor)
 */
async function buildMenuOrderUI() {
    if (document.getElementById('menu-order-ui')) return;
    
    const editorSection = document.querySelector('.page[data-page="editor"]');
    if (!editorSection) return;
    
    // Default fallback menu data
    const defaultMenuData = [
        { id: 'home', title: 'Home', children: [] },
        { 
            id: 'projects', 
            title: 'Projects', 
            children: [
                { id: 'projects-frankybird', title: 'FrankyBird' },
                { id: 'projects-shooter', title: 'Shooter' }
            ]
        },
        { 
            id: 'websites', 
            title: 'Websites',
            children: [
                { id: 'websites-dedenkarbeider', title: 'Dedenkarbeider' },
                { id: 'websites-klispoel', title: 'Klispoel' }
            ]
        },
        { id: 'home-assistant', title: 'Home Assistant', children: [] },
        { id: 'info', title: 'Info', children: [] }
    ];
    
    // Laad opgeslagen menu structuur van server, met localStorage backup fallback.
    // Volgorde: server → localStorage backup → hardcoded defaults.
    let editTree = null;
    // treeIsTrusted = de tree komt van de server en is dus de echte waarheid.
    // Zo niet, dan mag hij NOOIT automatisch teruggeschreven worden — dat is
    // exact hoe hele menu-secties eerder verdwenen: server even niet bereikbaar
    // → fallback naar een korte default-tree → eerste muisklik sloeg die op.
    let treeIsTrusted = false;
    try {
        const response = await fetch('/api/load-menu');
        if (response.ok) {
            const saved = await response.json();
            if (saved && Array.isArray(saved) && saved.length > 0) {
                editTree = saved;
                treeIsTrusted = true;
                log('✅ Loaded menu structure from server', 'info');
            }
        }
    } catch (err) {
        log('⚠️ Server load-menu fetch failed: ' + err.message, 'warn');
    }

    if (!editTree) {
        try {
            const backup = localStorage.getItem('menuTree_backup');
            if (backup) {
                const parsed = JSON.parse(backup);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    editTree = parsed;
                    log('♻️  Loaded menu structure from localStorage backup', 'warn');
                }
            }
        } catch {}
    }

    if (!editTree) {
        editTree = JSON.parse(JSON.stringify(defaultMenuData));
        log('ℹ️  Using hardcoded default menu structure', 'info');
    }

    if (!treeIsTrusted) {
        log('🔒 Menu niet van server geladen — automatisch opslaan is uitgeschakeld ' +
            'om te voorkomen dat een onvolledig menu het echte menu overschrijft. ' +
            'Herlaad de pagina zodra de server weer bereikbaar is.', 'warn');
    }

    const container = document.createElement('div');
    container.id = 'menu-order-ui';
    container.style.cssText = 'margin:15px 0;padding:12px;background:rgba(255,255,255,0.05);border-radius:6px;color:white;';
    
    const hint = document.createElement('p');
    hint.style.cssText = 'font-size:0.75rem;color:rgba(255,255,255,0.5);margin:0 0 8px;';
    hint.textContent = '← → volgorde  |  ↓ in submenu  |  ↑ uit submenu';
    
    const treeEl = document.createElement('div');
    treeEl.className = 'menu-editor';
    treeEl.id = 'menu-editor';
    
    /**
     * Hernoem een pagina zodat id/URL de nieuwe menu-positie volgt.
     * - DOM: <section data-page="..."> en <option value="..."> updaten
     * - Cache: window.pageContent + localStorage
     * - Server: data.json key hernoemen
     * - Als de nieuwe id al bestaat, wordt er een suffix toegevoegd.
     */
    const applyPageIdChange = async (oldId, newId) => {
        if (!oldId || !newId || oldId === newId) return newId;
        
        // Voorkom conflicten met bestaande ids
        const allIds = new Set();
        const collectIds = (nodes) => nodes.forEach(n => {
            allIds.add(n.id);
            if (n.children) collectIds(n.children);
        });
        collectIds(editTree);
        
        let finalId = newId;
        let suffix = 2;
        while (finalId !== oldId && allIds.has(finalId)) {
            finalId = `${newId}-${suffix++}`;
        }
        if (finalId === oldId) return oldId;
        
        // DOM section updaten
        const section = document.querySelector(`.page[data-page="${oldId}"]`);
        if (section) {
            section.dataset.page = finalId;
            // Laad opnieuw bij volgend bezoek
            delete section.dataset.loaded;
        }
        
        // Page-select option updaten
        const pageSelect = document.getElementById('page-select');
        if (pageSelect) {
            const opt = pageSelect.querySelector(`option[value="${CSS.escape(oldId)}"]`);
            if (opt) opt.value = finalId;
            if (pageSelect.value === oldId) pageSelect.value = finalId;
        }
        
        // URL-hash updaten als de gebruiker momenteel op deze pagina staat
        if (window.location.hash === `#${oldId}`) {
            // Vervang hash zonder extra history entry
            history.replaceState(null, '', `#${finalId}`);
        }
        
        // Server + cache.
        // BELANGRIJK: alleen de nieuwe id doorvoeren als de server de rename ook
        // écht heeft uitgevoerd. Anders wijst het menu naar een id waar geen
        // content-file bij hoort en lijkt de pagina leeg — precies wat er met
        // apps-agendawekker → apps-daykit gebeurde.
        let result;
        try {
            result = await renamePage(oldId, finalId);
        } catch (e) {
            result = { success: false, error: e.message };
        }

        if (result && result.success === false) {
            log(`❌ Rename mislukt (${oldId} → ${finalId}): ${result.error}. Id blijft ${oldId}.`, 'error');
            alert(
                `De pagina kon niet hernoemd worden (${oldId} → ${finalId}):\n${result.error || 'onbekende fout'}\n\n` +
                `Het menu-item houdt zijn oude id zodat de content bereikbaar blijft.`
            );
            // Rol de DOM-wijzigingen terug naar de oude id
            const revertSection = document.querySelector(`.page[data-page="${finalId}"]`);
            if (revertSection) revertSection.dataset.page = oldId;
            const ps = document.getElementById('page-select');
            if (ps) {
                const opt = ps.querySelector(`option[value="${CSS.escape(finalId)}"]`);
                if (opt) opt.value = oldId;
                if (ps.value === finalId) ps.value = oldId;
            }
            if (window.location.hash === `#${finalId}`) {
                history.replaceState(null, '', `#${oldId}`);
            }
            return oldId;
        }

        // Rename gelukt: de oude id verdwijnt bewust uit de tree.
        nextSaveAllowsRemovals = true;
        return finalId;
    };
    
    /**
     * Bereken de nieuwe id op basis van een parent-prefix.
     * - Met parentId: id wordt `{parentId}-{baseId}` (stript eventueel oude prefix)
     * - Zonder parentId: strip bekende top-level prefix
     */
    const computeIdForLocation = (currentId, parentId) => {
        if (parentId) {
            // Als al correct geprefixed, niets doen
            if (currentId === parentId || currentId.startsWith(`${parentId}-`)) return currentId;
            // Strip eventuele oude top-level prefix van andere parents
            let base = currentId;
            for (const p of editTree) {
                if (p.id !== parentId && base.startsWith(`${p.id}-`)) {
                    base = base.slice(p.id.length + 1);
                    break;
                }
            }
            return `${parentId}-${base}`;
        } else {
            // Naar top-level: strip bekende parent-prefix als die er is
            for (const p of editTree) {
                if (currentId.startsWith(`${p.id}-`)) {
                    return currentId.slice(p.id.length + 1);
                }
            }
            return currentId;
        }
    };
    
    /**
     * Laat GrapesJS editor switchen naar de gegeven pagina.
     * Past page-select waarde aan en triggert de bestaande change-handler
     * (die loadEditorContent aanroept).
     */
    const editPage = (pageId) => {
        const pageSelect = document.getElementById('page-select');
        if (!pageSelect) {
            log('page-select niet gevonden', 'warn');
            return;
        }
        // Zorg dat er een option voor deze id bestaat (kan ontbreken bij nieuwe pagina's)
        if (!pageSelect.querySelector(`option[value="${CSS.escape(pageId)}"]`)) {
            const opt = document.createElement('option');
            opt.value = pageId;
            opt.textContent = pageId;
            pageSelect.appendChild(opt);
        }
        pageSelect.value = pageId;
        pageSelect.dispatchEvent(new Event('change', { bubbles: true }));
        log(`✏️  Editing page: ${pageId}`, 'info');
        // Scroll de GrapesJS canvas in beeld voor visuele feedback
        const gjsEl = document.getElementById('gjs');
        if (gjsEl) gjsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    
    const mkBtn = (text, title, disabled, onClick) => {
        const b = document.createElement('button');
        b.textContent = text;
        b.title = title;
        b.style.cssText = 'padding:4px 8px;margin:0 2px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:white;border-radius:3px;cursor:pointer;';
        b.disabled = disabled;
        if (disabled) {
            b.style.opacity = '0.3';
            b.style.cursor = 'not-allowed';
        }
        b.addEventListener('click', onClick);
        return b;
    };
    
    /**
     * Synchroniseer #page-select dropdown met de huidige editTree.
     * Vervangt ALLE opties (zodat hardcoded opties uit index.html verdwijnen
     * en hernoemde/nieuwe pagina's automatisch verschijnen).
     */
    const syncPageSelect = () => {
        const ps = document.getElementById('page-select');
        if (!ps) return;
        const previousValue = ps.value;
        const options = [];
        editTree.forEach(item => {
            options.push({ id: item.id, title: item.title });
            if (item.children) {
                item.children.forEach(c => {
                    options.push({ id: c.id, title: `${item.title} → ${c.title}` });
                });
            }
        });
        ps.innerHTML = '';
        options.forEach(o => {
            const opt = document.createElement('option');
            opt.value = o.id;
            opt.textContent = o.title;
            ps.appendChild(opt);
        });
        // Behoud huidige selectie als die nog geldig is
        if (options.some(o => o.id === previousValue)) {
            ps.value = previousValue;
        } else if (options.length > 0) {
            ps.value = options[0].id;
        }
    };
    
    /**
     * Zorg dat er voor elke menu-id een <section class="page" data-page="..."> bestaat
     * zodat de router er naartoe kan navigeren.
     */
    const syncPageSections = () => {
        const ids = [];
        editTree.forEach(item => {
            ids.push(item.id);
            if (item.children) item.children.forEach(c => ids.push(c.id));
        });
        const pageContainer = document.querySelector('.page-container');
        if (!pageContainer) return;
        ids.forEach(id => {
            if (!document.querySelector(`.page[data-page="${id}"]`)) {
                const section = document.createElement('section');
                section.className = 'page';
                section.dataset.page = id;
                section.hidden = true;
                pageContainer.appendChild(section);
            }
        });
    };
    
    /**
     * Sla menu op naar server.
     * - Schrijft onmiddellijk een localStorage-backup (synchroon, overleeft crash/reload)
     * - Fetch draait async naar server
     * - Geen debounce: elke mutatie = directe save (voorkomt race met renamePage)
     * - Een 'beforeunload' handler hieronder flusht via sendBeacon zodat ook
     *   bij snelle tab-reload de laatste state de server haalt.
     */
    let isInitialRender = true;
    let pendingPayload = null;
    // Wordt op true gezet vlak vóór een render() die bewust menu-items of
    // pagina-ids laat verdwijnen (verwijderen / hernoemen bij verplaatsen).
    // De eerstvolgende save mag dan langs de server-side data-loss guard.
    let nextSaveAllowsRemovals = false;
    
    const writeLocalBackup = () => {
        try {
            localStorage.setItem('menuTree_backup', JSON.stringify(editTree));
        } catch {}
    };
    
    const autoSaveMenu = ({ allowRemovals = false } = {}) => {
        // Synchroon: update UI + localStorage meteen
        try { updateRealMenu(editTree); } catch (e) { log('updateRealMenu: ' + e.message, 'warn'); }
        try { updateSubmenuData(editTree); } catch (e) { log('updateSubmenuData: ' + e.message, 'warn'); }
        writeLocalBackup();

        // Nooit een niet-vertrouwde (fallback) tree naar de server schrijven.
        if (!treeIsTrusted) {
            log('🔒 Autosave overgeslagen: menu komt niet van de server', 'warn');
            return;
        }

        // Snapshot voor sendBeacon fallback
        pendingPayload = JSON.stringify({ menu: editTree, allowRemovals });
        const payloadAtSend = pendingPayload;

        // Fire async naar server (niet-blocking)
        fetch('/api/save-menu', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payloadAtSend
        }).then(async r => {
            if (r.ok) {
                // Alleen leegmaken als dit nog steeds de laatste payload is,
                // anders zou een trage oude save een nieuwere kunnen wissen.
                if (pendingPayload === payloadAtSend) pendingPayload = null;
                log('💾 Menu saved', 'info');
            } else if (r.status === 409) {
                const info = await r.json().catch(() => ({}));
                pendingPayload = null;
                log('🛑 Server weigerde de save: ' + (info.error || 'items zouden verdwijnen'), 'error');
                alert(
                    'Menu NIET opgeslagen — de server blokkeerde een wijziging die pagina\'s ' +
                    'uit het menu zou halen:\n\n' + (info.error || '') +
                    '\n\nGebruik de 🗑-knop als je bewust wilt verwijderen.'
                );
            } else {
                log('⚠️ Save menu failed: ' + r.status, 'warn');
            }
        }).catch(e => {
            log('⚠️ Save menu error: ' + e.message, 'warn');
        });
    };
    
    // Flush via sendBeacon bij page unload/reload zodat pending saves niet verloren gaan
    if (!window.__menuSaveBeaconAttached) {
        window.__menuSaveBeaconAttached = true;
        const flushBeacon = () => {
            if (pendingPayload && navigator.sendBeacon) {
                try {
                    const blob = new Blob([pendingPayload], { type: 'application/json' });
                    navigator.sendBeacon('/api/save-menu', blob);
                } catch {}
            }
        };
        window.addEventListener('pagehide', flushBeacon);
        window.addEventListener('beforeunload', flushBeacon);
    }
    
    const render = () => {
        treeEl.innerHTML = '';
        editTree.forEach((item, idx) => {
            // Parent container - children komen ONDER parent
            const parentContainer = document.createElement('div');
            parentContainer.className = 'menu-parent-container';

            // Main item row - COMPACT kolom layout (zoals origineel)
            const row = document.createElement('div');
            row.className = 'menu-editor-item';
            row.style.cssText = 'display:flex;flex-direction:column;gap:4px;padding:6px;background:rgba(255,255,255,0.05);border-radius:3px;';

            const inp = document.createElement('input');
            inp.type = 'text';
            inp.value = item.title;
            inp.className = 'menu-editor-item-label';
            inp.style.cssText = 'background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.2);color:white;border-radius:3px;padding:3px 6px;font-size:0.85rem;text-align:center;width:100%;box-sizing:border-box;font-weight:600;';
            inp.addEventListener('input', (e) => { item.title = e.target.value; });
            row.appendChild(inp);

            const ctrlRow = document.createElement('div');
            ctrlRow.className = 'menu-editor-item-controls';
            ctrlRow.style.cssText = 'display:flex;gap:2px;justify-content:center;';
            ctrlRow.appendChild(mkBtn('←', 'Naar links', idx === 0, () => {
                [editTree[idx-1], editTree[idx]] = [editTree[idx], editTree[idx-1]];
                render();
            }));
            ctrlRow.appendChild(mkBtn('→', 'Naar rechts', idx === editTree.length - 1, () => {
                [editTree[idx], editTree[idx+1]] = [editTree[idx+1], editTree[idx]];
                render();
            }));
            ctrlRow.appendChild(mkBtn('↓', 'In submenu', idx === 0, async () => {
                const removed = editTree.splice(idx, 1)[0];
                const parent = editTree[idx - 1];
                if (!parent.children) parent.children = [];
                // Bereken nieuwe id op basis van parent en hernoem pagina (URL/data)
                const newId = computeIdForLocation(removed.id, parent.id);
                const finalId = await applyPageIdChange(removed.id, newId);
                parent.children.push({ id: finalId, title: removed.title });
                render();
            }));
            ctrlRow.appendChild(mkBtn('✏️', 'Bewerk deze pagina', false, () => {
                editPage(item.id);
            }));
            ctrlRow.appendChild(mkBtn('🗑', 'Verwijder', false, () => {
                if (confirm(`"${item.title}" verwijderen uit menu?\n\n(De pagina-content blijft op de server bewaard.)`)) {
                    editTree.splice(idx, 1);
                    nextSaveAllowsRemovals = true;
                    render();
                }
            }));
            row.appendChild(ctrlRow);

            parentContainer.appendChild(row);

            // Children ONDER parent in dezelfde container
            if (item.children && item.children.length > 0) {
                item.children.forEach((child, cidx) => {
                    const childRow = document.createElement('div');
                    childRow.style.cssText = 'display:flex;flex-direction:column;gap:2px;padding:4px;background:rgba(255,255,255,0.02);border-radius:3px;border-top:1px solid rgba(255,255,255,0.1);';

                    const childInp = document.createElement('input');
                    childInp.type = 'text';
                    childInp.value = child.title;
                    childInp.style.cssText = 'background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.2);color:rgba(255,255,255,0.8);border-radius:3px;padding:2px 5px;font-size:0.8rem;text-align:center;width:100%;box-sizing:border-box;';
                    childInp.addEventListener('input', (e) => { child.title = e.target.value; });
                    childRow.appendChild(childInp);

                    const childCtrl = document.createElement('div');
                    childCtrl.style.cssText = 'display:flex;gap:2px;justify-content:center;';
                    childCtrl.appendChild(mkBtn('↑', 'Omhoog', cidx === 0, () => {
                        [item.children[cidx-1], item.children[cidx]] = [item.children[cidx], item.children[cidx-1]];
                        render();
                    }));
                    childCtrl.appendChild(mkBtn('↓', 'Omlaag', cidx === item.children.length - 1, () => {
                        [item.children[cidx], item.children[cidx+1]] = [item.children[cidx+1], item.children[cidx]];
                        render();
                    }));
                    childCtrl.appendChild(mkBtn('↑', 'Uit submenu', false, async () => {
                        const removed = item.children.splice(cidx, 1)[0];
                        // Strip parent-prefix uit id bij promotie naar top-level
                        const newId = computeIdForLocation(removed.id, null);
                        const finalId = await applyPageIdChange(removed.id, newId);
                        editTree.splice(idx + 1, 0, { id: finalId, title: removed.title, children: [] });
                        render();
                    }));
                    childCtrl.appendChild(mkBtn('✏️', 'Bewerk deze pagina', false, () => {
                        editPage(child.id);
                    }));
                    childCtrl.appendChild(mkBtn('🗑', 'Verwijder', false, () => {
                        if (confirm(`"${child.title}" verwijderen?\n\n(De pagina-content blijft op de server bewaard.)`)) {
                            item.children.splice(cidx, 1);
                            nextSaveAllowsRemovals = true;
                            render();
                        }
                    }));
                    childRow.appendChild(childCtrl);

                    parentContainer.appendChild(childRow);
                });
            }

            treeEl.appendChild(parentContainer);
        });
        // Houd dropdown + DOM sections in sync met de tree na elke wijziging
        syncPageSelect();
        syncPageSections();
        // Auto-save naar server (skip de allereerste render bij init)
        if (!isInitialRender) {
            const allowRemovals = nextSaveAllowsRemovals;
            nextSaveAllowsRemovals = false;
            autoSaveMenu({ allowRemovals });
        }
        isInitialRender = false;
    };
    render();

    const addPageBtn = document.createElement('button');
    addPageBtn.textContent = '+ Nieuwe pagina';
    addPageBtn.style.cssText = 'margin:8px 0 0;padding:5px 14px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.2);color:white;border-radius:4px;cursor:pointer;font-size:0.82rem;width:100%;';
    addPageBtn.addEventListener('click', () => {
        const rawId = prompt('Pagina ID (bijv. over-mij, geen spaties of hoofdletters):');
        if (!rawId || !rawId.trim()) return;
        const cleanId = rawId.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        if (!cleanId) { alert('Ongeldig ID.'); return; }
        if (editTree.find(i => i.id === cleanId) || editTree.some(i => i.children && i.children.find(c => c.id === cleanId))) {
            alert(`ID "${cleanId}" bestaat al.`);
            return;
        }
        const title = prompt('Pagina titel (bijv. "Over Mij"):');
        if (!title || !title.trim()) return;
        editTree.push({ id: cleanId, title: title.trim(), children: [] });
        render(); // syncPageSelect + syncPageSections + autoSaveMenu lopen automatisch mee
    });
    
    const collapseEl = document.createElement('div');
    collapseEl.style.display = 'none'; // Standaard ingeklapt
    collapseEl.appendChild(hint);
    collapseEl.appendChild(treeEl);
    collapseEl.appendChild(addPageBtn);
    
    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Sla structuur op';
    saveBtn.style.cssText = 'margin:10px 0 0;padding:10px;display:block;width:100%;background:rgba(255,0,0,0.3);border:1px solid rgba(255,0,0,0.5);color:white;border-radius:6px;cursor:pointer;font-weight:600;font-size:0.9rem;';
    saveBtn.addEventListener('click', async () => {
        try {
            log('💾 Saving menu structure...', 'info');
            
            // 1. Update het ECHTE menu onderin de pagina
            updateRealMenu(editTree);
            
            // 2. Update submenu data in menu.js
            updateSubmenuData(editTree);
            
            // 3. Save to server
            const response = await fetch('/api/save-menu', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ menu: editTree })
            });
            
            if (response.ok) {
                log('✅ Menu structure saved to server!', 'info');
                saveBtn.textContent = '✓ Opgeslagen op server!';
                saveBtn.style.background = '#00aa00';
                setTimeout(() => {
                    saveBtn.textContent = 'Sla structuur op';
                    saveBtn.style.background = 'rgba(255,0,0,0.3)';
                }, 2000);
            } else {
                const errText = await response.text().catch(() => '');
                throw new Error(`Server fout ${response.status}: ${errText}`);
            }
        } catch (error) {
            log('❌ Failed to save menu structure: ' + error.message, 'error');
            saveBtn.textContent = '✗ Fout: ' + error.message.slice(0, 40);
            saveBtn.style.background = 'rgba(180,0,0,0.5)';
            saveBtn.style.fontSize = '0.75rem';
            setTimeout(() => {
                saveBtn.textContent = 'Sla structuur op';
                saveBtn.style.background = 'rgba(255,0,0,0.3)';
                saveBtn.style.fontSize = '';
            }, 4000);
        }
    });
    collapseEl.appendChild(saveBtn);

    
    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'toggle-menu-editor';
    toggleBtn.textContent = '▶ Menu Structuur';
    toggleBtn.style.cssText = 'width:100%;padding:10px;cursor:pointer;background:rgba(255,0,0,0.3);border:1px solid rgba(255,0,0,0.5);color:white;border-radius:6px;font-weight:600;margin-bottom:10px;';
    toggleBtn.addEventListener('click', () => {
        const isOpen = collapseEl.style.display !== 'none';
        collapseEl.style.display = isOpen ? 'none' : 'block';
        toggleBtn.textContent = isOpen ? '▶ Menu Structuur' : '▼ Menu Structuur';

    });
    
    container.appendChild(toggleBtn);
    container.appendChild(collapseEl);
    
    // Verplaats page selector ONDER menu editor
    const pageSelect = document.getElementById('page-select');
    if (pageSelect) {
        const selectContainer = document.createElement('div');
        selectContainer.style.cssText = 'margin:10px 0;padding:12px;background:rgba(255,0,0,0.08);border:1px solid rgba(255,0,0,0.4);border-radius:6px;';
        
        const selectLabel = document.createElement('label');
        selectLabel.textContent = 'Selecteer pagina om te bewerken:';
        selectLabel.style.cssText = 'display:block;margin-bottom:8px;color:white;font-weight:500;';
        
        pageSelect.style.cssText = 'width:100%;padding:8px;background:#000000;border:1px solid #ff0000;color:white;border-radius:6px;font-size:1rem;cursor:pointer;outline:none;color-scheme:dark;';
        
        selectContainer.appendChild(selectLabel);
        selectContainer.appendChild(pageSelect);
        container.appendChild(selectContainer);
    }

    const saveContentBtn = document.getElementById('save-content');
    if (saveContentBtn) {
        container.appendChild(saveContentBtn);
    }
    
    const gjsEl = document.getElementById('gjs');
    if (gjsEl) {
        editorSection.insertBefore(container, gjsEl);
    } else {
        editorSection.appendChild(container);
    }
    
    log('✅ Menu editor UI built', 'info');
}
