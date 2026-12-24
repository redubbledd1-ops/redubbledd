/**
 * Selection Module
 * 
 * Handles element selectie in de editor:
 * - Selecteren van elementen
 * - Visual feedback
 * - Selection state management
 */

import { setState, getState } from '../core/app.js';
import { log } from '../utils/helpers.js';

let selectedComponent = null;

/**
 * Selecteer een element in de editor
 */
export function selectElement(element) {
    // Deselect previous
    if (selectedComponent) {
        deselectElement();
    }
    
    selectedComponent = element;
    
    // Visual feedback
    if (element) {
        element.classList.add('selected');
        setState('selectedElement', element);
        log(`Element selected: ${element.tagName}`, 'info');
    }
}

/**
 * Deselect huidig element
 */
export function deselectElement() {
    if (selectedComponent) {
        selectedComponent.classList.remove('selected');
        selectedComponent = null;
        setState('selectedElement', null);
        log('Element deselected', 'info');
    }
}

/**
 * Get currently selected element
 */
export function getSelectedElement() {
    return selectedComponent;
}

/**
 * Check of er een element geselecteerd is
 */
export function hasSelection() {
    return selectedComponent !== null;
}

/**
 * Clear selection (alias voor deselectElement)
 */
export function clearSelection() {
    deselectElement();
}

/**
 * Toggle selection van element
 */
export function toggleSelection(element) {
    if (selectedComponent === element) {
        deselectElement();
    } else {
        selectElement(element);
    }
}
