/**
 * DOM Utility Functions
 * 
 * Helper functies voor DOM manipulatie en queries.
 * Gebruik dit voor herbruikbare DOM operaties.
 */

/**
 * Query selector wrapper met null check
 */
export function $(selector, parent = document) {
    return parent.querySelector(selector);
}

/**
 * Query selector all wrapper
 */
export function $$(selector, parent = document) {
    return Array.from(parent.querySelectorAll(selector));
}

/**
 * Element aanmaken met opties
 */
export function createElement(tag, options = {}) {
    const el = document.createElement(tag);
    
    if (options.className) el.className = options.className;
    if (options.id) el.id = options.id;
    if (options.text) el.textContent = options.text;
    if (options.html) el.innerHTML = options.html;
    if (options.attrs) {
        Object.entries(options.attrs).forEach(([key, value]) => {
            el.setAttribute(key, value);
        });
    }
    if (options.styles) {
        Object.assign(el.style, options.styles);
    }
    
    return el;
}

/**
 * Toggle class op element
 */
export function toggleClass(element, className, force) {
    if (!element) return;
    element.classList.toggle(className, force);
}

/**
 * Show/hide element
 */
export function show(element) {
    if (!element) return;
    element.hidden = false;
    element.style.display = '';
}

export function hide(element) {
    if (!element) return;
    element.hidden = true;
    element.style.display = 'none';
}

/**
 * Event listener helper met cleanup
 */
export function on(element, event, handler, options) {
    if (!element) return () => {};
    element.addEventListener(event, handler, options);
    return () => element.removeEventListener(event, handler, options);
}

/**
 * Delegate event listener
 */
export function delegate(parent, selector, event, handler) {
    return on(parent, event, (e) => {
        const target = e.target.closest(selector);
        if (target) {
            handler.call(target, e);
        }
    });
}

/**
 * Wait for DOM ready
 */
export function ready(callback) {
    if (document.readyState !== 'loading') {
        callback();
    } else {
        document.addEventListener('DOMContentLoaded', callback);
    }
}
