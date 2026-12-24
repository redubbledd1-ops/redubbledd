/**
 * Modal Component
 * 
 * Herbruikbare modal dialogs:
 * - Show/hide modals
 * - Confirm dialogs
 * - Custom content modals
 */

import { createElement, on, $ } from '../utils/dom.js';
import { log } from '../utils/helpers.js';

let activeModal = null;

/**
 * Maak een modal
 */
export function createModal(options = {}) {
    const {
        title = 'Modal',
        content = '',
        buttons = [],
        onClose = null,
        closeOnOverlay = true
    } = options;
    
    // Modal container
    const modal = createElement('div', {
        className: 'modal-overlay',
        styles: {
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000
        }
    });
    
    // Modal dialog
    const dialog = createElement('div', {
        className: 'modal-dialog',
        styles: {
            background: '#1a1a1a',
            borderRadius: '8px',
            padding: '20px',
            maxWidth: '500px',
            width: '90%',
            maxHeight: '80vh',
            overflow: 'auto',
            border: '1px solid rgba(255, 255, 255, 0.2)'
        }
    });
    
    // Title
    const titleEl = createElement('h2', {
        text: title,
        styles: {
            marginTop: 0,
            color: '#fff',
            marginBottom: '15px'
        }
    });
    
    // Content
    const contentEl = createElement('div', {
        className: 'modal-content',
        html: content,
        styles: {
            color: '#fff',
            marginBottom: '20px'
        }
    });
    
    // Buttons
    const buttonsEl = createElement('div', {
        className: 'modal-buttons',
        styles: {
            display: 'flex',
            gap: '10px',
            justifyContent: 'flex-end'
        }
    });
    
    buttons.forEach(btn => {
        const button = createElement('button', {
            text: btn.text || 'OK',
            styles: {
                padding: '8px 16px',
                background: btn.primary ? '#ff0000' : 'rgba(255, 255, 255, 0.1)',
                color: '#fff',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer'
            }
        });
        
        on(button, 'click', () => {
            if (btn.onClick) btn.onClick();
            closeModal(modal);
        });
        
        buttonsEl.appendChild(button);
    });
    
    // Assemble
    dialog.appendChild(titleEl);
    dialog.appendChild(contentEl);
    dialog.appendChild(buttonsEl);
    modal.appendChild(dialog);
    
    // Close on overlay click
    if (closeOnOverlay) {
        on(modal, 'click', (e) => {
            if (e.target === modal) {
                closeModal(modal);
                if (onClose) onClose();
            }
        });
    }
    
    // ESC key to close
    const escHandler = (e) => {
        if (e.key === 'Escape') {
            closeModal(modal);
            if (onClose) onClose();
        }
    };
    on(document, 'keydown', escHandler);
    
    // Store cleanup
    modal._cleanup = () => {
        document.removeEventListener('keydown', escHandler);
    };
    
    return modal;
}

/**
 * Show modal
 */
export function showModal(modal) {
    if (activeModal) {
        closeModal(activeModal);
    }
    
    document.body.appendChild(modal);
    activeModal = modal;
    log('Modal opened', 'info');
}

/**
 * Close modal
 */
export function closeModal(modal) {
    if (modal && modal.parentNode) {
        modal.parentNode.removeChild(modal);
        if (modal._cleanup) modal._cleanup();
        if (activeModal === modal) {
            activeModal = null;
        }
        log('Modal closed', 'info');
    }
}

/**
 * Confirm dialog
 */
export function confirm(message, onConfirm, onCancel) {
    const modal = createModal({
        title: 'Confirm',
        content: `<p>${message}</p>`,
        buttons: [
            {
                text: 'Cancel',
                onClick: onCancel
            },
            {
                text: 'OK',
                primary: true,
                onClick: onConfirm
            }
        ]
    });
    
    showModal(modal);
    return modal;
}

/**
 * Alert dialog
 */
export function alert(message, onClose) {
    const modal = createModal({
        title: 'Alert',
        content: `<p>${message}</p>`,
        buttons: [
            {
                text: 'OK',
                primary: true,
                onClick: onClose
            }
        ]
    });
    
    showModal(modal);
    return modal;
}
