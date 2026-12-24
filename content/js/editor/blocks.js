/**
 * Blocks Module
 * 
 * Definieert verschillende block types voor de editor:
 * - Text blocks
 * - Image blocks
 * - Image + Text combinaties
 * - Custom blocks
 */

import { log } from '../utils/helpers.js';

/**
 * Block type definities
 */
export const blockTypes = {
    TEXT: 'text',
    IMAGE: 'image',
    IMAGE_TEXT: 'image-text',
    HEADING: 'heading',
    GRID_2: 'grid-2',
    GRID_3: 'grid-3'
};

/**
 * Maak een text block
 */
export function createTextBlock(content = 'New text block') {
    return {
        type: blockTypes.TEXT,
        tagName: 'p',
        content: content,
        attributes: {
            class: 'text-block'
        }
    };
}

/**
 * Maak een image block
 */
export function createImageBlock(src = '', alt = 'Image') {
    return {
        type: blockTypes.IMAGE,
        tagName: 'img',
        attributes: {
            src: src,
            alt: alt,
            class: 'image-block'
        }
    };
}

/**
 * Maak een image + text block
 */
export function createImageTextBlock(imageSrc = '', text = 'Description') {
    return {
        type: blockTypes.IMAGE_TEXT,
        tagName: 'div',
        attributes: {
            class: 'image-text-block'
        },
        children: [
            createImageBlock(imageSrc),
            createTextBlock(text)
        ]
    };
}

/**
 * Maak een heading block
 */
export function createHeadingBlock(level = 2, content = 'Heading') {
    return {
        type: blockTypes.HEADING,
        tagName: `h${level}`,
        content: content,
        attributes: {
            class: 'heading-block'
        }
    };
}

/**
 * Maak een grid block
 */
export function createGridBlock(columns = 2, items = []) {
    return {
        type: columns === 2 ? blockTypes.GRID_2 : blockTypes.GRID_3,
        tagName: 'div',
        attributes: {
            class: `grid-${columns}`
        },
        children: items
    };
}

/**
 * Render een block naar HTML element
 */
export function renderBlock(block) {
    const element = document.createElement(block.tagName);
    
    // Set attributes
    if (block.attributes) {
        Object.entries(block.attributes).forEach(([key, value]) => {
            element.setAttribute(key, value);
        });
    }
    
    // Set content
    if (block.content) {
        element.textContent = block.content;
    }
    
    // Render children
    if (block.children) {
        block.children.forEach(child => {
            const childElement = renderBlock(child);
            element.appendChild(childElement);
        });
    }
    
    return element;
}

/**
 * Get block definition by type
 */
export function getBlockDefinition(type) {
    const definitions = {
        [blockTypes.TEXT]: {
            label: 'Text Block',
            icon: '📝',
            create: createTextBlock
        },
        [blockTypes.IMAGE]: {
            label: 'Image Block',
            icon: '🖼️',
            create: createImageBlock
        },
        [blockTypes.IMAGE_TEXT]: {
            label: 'Image + Text',
            icon: '🖼️📝',
            create: createImageTextBlock
        },
        [blockTypes.HEADING]: {
            label: 'Heading',
            icon: '📰',
            create: createHeadingBlock
        },
        [blockTypes.GRID_2]: {
            label: '2 Column Grid',
            icon: '⊞',
            create: () => createGridBlock(2)
        },
        [blockTypes.GRID_3]: {
            label: '3 Column Grid',
            icon: '⊞',
            create: () => createGridBlock(3)
        }
    };
    
    return definitions[type];
}

/**
 * Get all available block types
 */
export function getAllBlockTypes() {
    return Object.values(blockTypes).map(type => ({
        type,
        ...getBlockDefinition(type)
    }));
}
