/**
 * Image Picker Component
 * 
 * Image selectie popup:
 * - Toon beschikbare images
 * - Image selectie
 * - Upload functionaliteit (toekomstig)
 */

import { createElement, on } from '../utils/dom.js';
import { log } from '../utils/helpers.js';
import { getImageList } from '../core/api.js';
import { createModal, showModal, closeModal } from './modal.js';

/**
 * Open image picker
 */
export async function openImagePicker(onSelect) {
    log('Opening image picker...', 'info');
    
    try {
        // Haal image list op
        const images = await getImageList();
        
        if (images.length === 0) {
            log('No images found', 'warn');
            return;
        }
        
        // Maak image grid
        const grid = createElement('div', {
            className: 'image-picker-grid',
            styles: {
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                gap: '10px',
                maxHeight: '400px',
                overflow: 'auto'
            }
        });
        
        // Add images
        images.forEach(imagePath => {
            const item = createImageItem(imagePath, () => {
                if (onSelect) onSelect(imagePath);
                closeModal(modal);
            });
            grid.appendChild(item);
        });
        
        // Maak modal
        const modal = createModal({
            title: 'Select Image',
            content: grid.outerHTML,
            buttons: [
                {
                    text: 'Cancel',
                    onClick: () => {}
                }
            ]
        });
        
        // Re-attach click handlers (omdat we innerHTML gebruiken)
        const modalGrid = modal.querySelector('.image-picker-grid');
        const items = modalGrid.querySelectorAll('.image-picker-item');
        
        items.forEach((item, index) => {
            on(item, 'click', () => {
                if (onSelect) onSelect(images[index]);
                closeModal(modal);
            });
        });
        
        showModal(modal);
        
    } catch (error) {
        log(`Image picker error: ${error.message}`, 'error');
    }
}

/**
 * Maak image item voor grid
 */
function createImageItem(imagePath, onClick) {
    const item = createElement('div', {
        className: 'image-picker-item',
        styles: {
            cursor: 'pointer',
            border: '2px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '4px',
            overflow: 'hidden',
            transition: 'border-color 0.2s',
            aspectRatio: '1'
        }
    });
    
    const img = createElement('img', {
        attrs: {
            src: imagePath,
            alt: imagePath.split('/').pop(),
            loading: 'lazy'
        },
        styles: {
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block'
        }
    });
    
    item.appendChild(img);
    
    // Hover effect
    on(item, 'mouseenter', () => {
        item.style.borderColor = '#ff0000';
    });
    
    on(item, 'mouseleave', () => {
        item.style.borderColor = 'rgba(255, 255, 255, 0.1)';
    });
    
    if (onClick) {
        on(item, 'click', onClick);
    }
    
    return item;
}

/**
 * Quick image select (zonder modal, voor inline gebruik)
 */
export async function selectImage(callback) {
    return openImagePicker(callback);
}
