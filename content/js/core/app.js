/**
 * App Core Module
 * 
 * Centrale applicatie state en initialisatie.
 * Dit is het hart van de applicatie.
 */

import { log } from '../utils/helpers.js';

/**
 * Globale applicatie state
 */
const state = {
    currentPage: 'home',
    isEditorMode: false,
    isLoggedIn: false,
    selectedElement: null,
    isDirty: false,  // Heeft de gebruiker onopgeslagen wijzigingen?
    user: null,
    settings: {
        particlesEnabled: true,
        autoSave: false
    }
};

/**
 * State change listeners
 */
const listeners = new Map();

/**
 * Get state value
 */
export function getState(key) {
    return key ? state[key] : { ...state };
}

/**
 * Set state value en trigger listeners
 */
export function setState(key, value) {
    const oldValue = state[key];
    state[key] = value;
    
    log(`State updated: ${key}`, 'info');
    
    // Trigger listeners voor deze key
    const keyListeners = listeners.get(key) || [];
    keyListeners.forEach(callback => {
        callback(value, oldValue);
    });
}

/**
 * Subscribe to state changes
 */
export function subscribe(key, callback) {
    if (!listeners.has(key)) {
        listeners.set(key, []);
    }
    listeners.get(key).push(callback);
    
    // Return unsubscribe functie
    return () => {
        const keyListeners = listeners.get(key);
        const index = keyListeners.indexOf(callback);
        if (index > -1) {
            keyListeners.splice(index, 1);
        }
    };
}

/**
 * Reset state naar defaults
 */
export function resetState() {
    state.selectedElement = null;
    state.isDirty = false;
    log('State reset', 'info');
}

/**
 * Initialiseer applicatie
 */
export function initApp() {
    log('Initializing application...', 'info');
    
    // Laad settings uit localStorage
    const savedSettings = localStorage.getItem('app_settings');
    if (savedSettings) {
        try {
            Object.assign(state.settings, JSON.parse(savedSettings));
        } catch (e) {
            log('Failed to load settings', 'warn');
        }
    }
    
    // Setup global error handler
    window.addEventListener('error', (event) => {
        log(`Global error: ${event.message}`, 'error');
    });
    
    // Setup beforeunload warning voor unsaved changes
    window.addEventListener('beforeunload', (event) => {
        if (state.isDirty) {
            event.preventDefault();
            event.returnValue = '';
        }
    });
    
    log('Application initialized', 'info');
}

/**
 * Save settings
 */
export function saveSettings() {
    localStorage.setItem('app_settings', JSON.stringify(state.settings));
    log('Settings saved', 'info');
}
