/**
 * Menu Component
 * 
 * Navigation menu met submenu functionaliteit:
 * - Main navigation
 * - Submenu hover logic
 * - Active state management
 */

import { $, $$, on, delegate, show, hide } from '../utils/dom.js';
import { log } from '../utils/helpers.js';
import { navigateTo } from '../core/router.js';

let submenuData = {
    'projects': [
        { name: 'FrankyBird', page: 'projects-frankybird' },
        { name: 'Shooter', page: 'projects-shooter' },
        { name: 'Zlap', page: 'projects-zlap' }
    ],
    'websites': [
        { name: 'Dedenkarbeider', page: 'websites-dedenkarbeider' },
        { name: 'Klispoel', page: 'websites-klispoel' }
    ]
};

let currentSubmenu = null;

/**
 * Initialiseer menu
 */
export function initMenu() {
    const menuItems = $$('.menu-item');
    const submenuEl = $('#submenu');
    
    if (!submenuEl) {
        log('Submenu element not found', 'warn');
        return;
    }
    
    const sideMenu = $('.side-menu');

    // Menu item clicks + hover
    menuItems.forEach(item => {
        on(item, 'click', (e) => {
            e.preventDefault();
            hideSubmenu(submenuEl);
            navigateTo(item.dataset.page);
        });
        
        on(item, 'mouseenter', () => {
            const page = item.dataset.page;
            if (submenuData[page]) {
                showSubmenu(page, submenuEl);
            } else {
                hideSubmenu(submenuEl);
            }
        });
    });
    
    // Hide immediately when mouse leaves menu bar — unless going into the submenu
    if (sideMenu) {
        on(sideMenu, 'mouseleave', (e) => {
            const to = e.relatedTarget;
            if (to === submenuEl || submenuEl.contains(to)) return;
            hideSubmenu(submenuEl);
        });
    }
    
    // Hide immediately when mouse leaves submenu — unless going back into the menu
    on(submenuEl, 'mouseleave', (e) => {
        const to = e.relatedTarget;
        if (sideMenu && (to === sideMenu || sideMenu.contains(to))) return;
        hideSubmenu(submenuEl);
    });
    
    // Submenu item clicks
    delegate(submenuEl, '.submenu-item', 'click', function(e) {
        e.preventDefault();
        const page = this.dataset.page;
        navigateTo(page);
        hideSubmenu(submenuEl);
    });
    
    log('Menu initialized', 'info');
}

/**
 * Show submenu
 */
function showSubmenu(parentPage, submenuEl) {
    if (currentSubmenu === parentPage) return;
    
    currentSubmenu = parentPage;
    const items = submenuData[parentPage] || [];
    
    // Clear existing
    submenuEl.innerHTML = '';
    
    // Add items
    items.forEach(item => {
        const link = document.createElement('a');
        link.href = `#${item.page}`;
        link.className = 'submenu-item';
        link.dataset.page = item.page;
        link.textContent = item.name;
        submenuEl.appendChild(link);
    });
    
    // Positioneer submenu ONDER menu balk, gecentreerd onder parent
    const parentMenuItem = $(`.menu-item[data-page="${parentPage}"]`);
    const sideMenu = $('.side-menu');
    if (parentMenuItem && sideMenu) {
        const parentRect = parentMenuItem.getBoundingClientRect();
        const menuRect = sideMenu.getBoundingClientRect();
        const parentMid = parentRect.left + parentRect.width / 2;
        
        submenuEl.style.top = menuRect.bottom + 'px';
        submenuEl.style.bottom = 'auto';
        submenuEl.style.left = parentMid + 'px';
        submenuEl.style.transform = 'translateX(-50%)';
        
        log(`📍 Submenu below menu at top:${menuRect.bottom + 2}px centered at:${parentMid}px`, 'info');
    }
    
    show(submenuEl);
    log(`Submenu shown: ${parentPage}`, 'info');
}

/**
 * Hide submenu
 */
function hideSubmenu(submenuEl) {
    hide(submenuEl);
    currentSubmenu = null;
}

/**
 * Update submenu data
 */
export function setSubmenuData(data) {
    submenuData = { ...data };
    log('Submenu data updated', 'info');
}

/**
 * Get submenu data
 */
export function getSubmenuData() {
    return { ...submenuData };
}

/**
 * Add submenu item
 */
export function addSubmenuItem(parentPage, item) {
    if (!submenuData[parentPage]) {
        submenuData[parentPage] = [];
    }
    submenuData[parentPage].push(item);
    log(`Submenu item added to ${parentPage}`, 'info');
}
