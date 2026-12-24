/**
 * Title Morph
 *
 * Per-letter scramble/glide animatie voor de zichtbare <h1 class="main-title">.
 * Geport uit redubbleddBackup/backend/script.js (vereenvoudigd: zonder de
 * idle-motion engine — enkel de morph van oude naar nieuwe titel).
 */

let titleEl = null;
let initialized = false;
let charWidthCache = new Map();
let activeMorphToken = 0;

const isMobile = () => {
    const mq = window.matchMedia?.('(max-width: 768px)');
    if (mq && mq.matches) return true;
    if ((navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 768) return true;
    return window.innerWidth <= 768;
};

const splitText = (text) => {
    const normalized = (text ?? '').replace(/\s+/g, ' ').trimEnd();
    return Array.from(normalized);
};

const createLetterWrap = (ch, introDelayMs = null) => {
    const wrap = document.createElement('span');
    wrap.className = 'letter-wrap';

    const letter = document.createElement('span');
    letter.className = 'letter' + (ch === ' ' ? ' letter-space' : '');

    const charEl = document.createElement('span');
    charEl.className = 'letter-char';
    charEl.textContent = ch === ' ' ? '\u00A0' : ch;

    if (typeof introDelayMs === 'number') {
        letter.style.animation = `letterIn 900ms cubic-bezier(0.2, 0.9, 0.2, 1) ${introDelayMs}ms forwards`;
        letter.addEventListener('animationend', () => {
            letter.style.opacity = '1';
        }, { once: true });
    } else {
        letter.style.opacity = '1';
    }

    letter.appendChild(charEl);
    wrap.appendChild(letter);
    return { wrap, letter, charEl };
};

const measureCharWidth = (ch) => {
    if (!titleEl) return 0;
    const key = ch || '\u00A0';
    if (charWidthCache.has(key)) return charWidthCache.get(key);
    const probeWrap = document.createElement('span');
    probeWrap.className = 'letter-wrap';
    const probe = document.createElement('span');
    probe.className = 'letter';
    const probeChar = document.createElement('span');
    probeChar.className = 'letter-char';
    probeChar.textContent = key;
    probe.appendChild(probeChar);
    probeWrap.appendChild(probe);
    probeWrap.style.position = 'absolute';
    probeWrap.style.visibility = 'hidden';
    probeWrap.style.pointerEvents = 'none';
    probeWrap.style.whiteSpace = 'pre';
    titleEl.appendChild(probeWrap);
    const w = probeWrap.getBoundingClientRect().width;
    probeWrap.remove();
    charWidthCache.set(key, w);
    return w;
};

const buildTitle = (text, { intro = false } = {}) => {
    if (!titleEl) return;
    if (isMobile()) {
        titleEl.textContent = text || '';
        return;
    }
    const chars = splitText(text);
    titleEl.textContent = '';
    for (let i = 0; i < chars.length; i++) {
        const delay = intro ? (i * 22 + Math.random() * 35) : null;
        const { wrap } = createLetterWrap(chars[i], delay);
        titleEl.appendChild(wrap);
    }
};

const ALPHA_LOWER = 'abcdefghijklmnopqrstuvwxyz';
const ALPHA_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';

const pickSetFor = (ch) => {
    if (ALPHA_LOWER.includes(ch)) return ALPHA_LOWER;
    if (ALPHA_UPPER.includes(ch)) return ALPHA_UPPER;
    if (DIGITS.includes(ch)) return DIGITS;
    return null;
};

const morphTitleTo = (newTitle) => {
    if (!titleEl) return;
    
    if (isMobile()) {
        titleEl.textContent = newTitle || '';
        return;
    }

    activeMorphToken += 1;
    const token = activeMorphToken;

    const oldWraps = Array.from(titleEl.querySelectorAll('.letter-wrap'));
    const oldLen = oldWraps.length;
    const newChars = splitText(newTitle);

    // Fade-out van overtollige letters met stagger
    if (oldLen > newChars.length) {
        const fadeOutDuration = 320;
        const fadeOutStagger = 45;
        for (let i = newChars.length; i < oldLen; i++) {
            const wrap = oldWraps[i];
            const letter = wrap.querySelector('.letter');
            if (letter) {
                const delayOffset = (i - newChars.length) * fadeOutStagger;
                letter.style.transition = `opacity ${fadeOutDuration}ms ease-out`;
                setTimeout(() => {
                    if (token === activeMorphToken) letter.style.opacity = '0';
                }, delayOffset);
                setTimeout(() => {
                    if (token === activeMorphToken) wrap.remove();
                }, delayOffset + fadeOutDuration);
            }
        }
    }

    // Voeg lege wraps toe als de nieuwe titel langer is
    const afterTrim = Array.from(titleEl.querySelectorAll('.letter-wrap'));
    for (let i = afterTrim.length; i < newChars.length; i++) {
        const { wrap } = createLetterWrap(' ', null);
        titleEl.appendChild(wrap);
    }

    const finalWraps = Array.from(titleEl.querySelectorAll('.letter-wrap'));
    finalWraps.forEach((w) => { w.style.width = ''; });

    try { titleEl.style.transform = 'scale(1)'; } catch (e) { /* noop */ }

    const minDelay = 60;
    const extraDelay = 200;
    const staggerMs = 90;
    const titleLen = newChars.length;
    const stepReduction = titleLen > 14 ? 0.35 : titleLen > 10 ? 0.55 : titleLen > 7 ? 0.75 : 1;

    finalWraps.forEach((wrap, i) => {
        if (token !== activeMorphToken) return;
        const letter = wrap.querySelector('.letter');
        const charEl = wrap.querySelector('.letter-char');
        const current = (charEl && charEl.textContent) ? charEl.textContent : ' ';
        const target = newChars[i] === undefined
            ? '\u00A0'
            : (newChars[i] === ' ' ? '\u00A0' : newChars[i]);

        if (letter) letter.style.opacity = '1';
        wrap.style.transition = 'width 140ms ease';

        if (target === '\u00A0' || current === target) {
            if (charEl) charEl.textContent = target;
            const wLock = measureCharWidth(target);
            wrap.style.width = `${wLock.toFixed(2)}px`;
            return;
        }

        const set = pickSetFor(target);
        if (!set) {
            wrap.style.width = `${measureCharWidth(current).toFixed(2)}px`;
            setTimeout(() => {
                if (token === activeMorphToken && charEl) {
                    charEl.textContent = target;
                    wrap.style.width = `${measureCharWidth(target).toFixed(2)}px`;
                }
            }, i * staggerMs);
            return;
        }

        let startIdx = set.indexOf(current);
        if (startIdx < 0) startIdx = 0;
        const targetIdx = set.indexOf(target);
        const rawSteps = (targetIdx - startIdx + set.length) % set.length;
        const steps = Math.max(1, Math.round(rawSteps * stepReduction));

        setTimeout(() => {
            if (token !== activeMorphToken) return;
            wrap.style.width = `${measureCharWidth(current).toFixed(2)}px`;
            let count = 0;
            let idx = startIdx;
            const stepOnce = () => {
                if (token !== activeMorphToken) return;
                if (count >= steps) {
                    charEl.textContent = target;
                    wrap.style.width = `${measureCharWidth(target).toFixed(2)}px`;
                    return;
                }
                idx = (idx + 1) % set.length;
                charEl.textContent = set[idx];
                wrap.style.width = `${measureCharWidth(set[idx]).toFixed(2)}px`;
                count += 1;
                const f = count / Math.max(1, steps);
                const delay = minDelay + extraDelay * (4 * Math.pow(f - 0.5, 2));
                setTimeout(stepOnce, delay);
            };
            stepOnce();
        }, i * staggerMs);
    });
};

/**
 * Publieke API: zet de main-title op `text`.
 * Eerste call doet een intro-build (letterIn animatie),
 * vervolgcalls doen een morph van oude naar nieuwe titel.
 */
export function setMainTitle(text) {
    if (!titleEl) {
        titleEl = document.querySelector('.main-title');
        if (!titleEl) return;
    }
    if (!initialized) {
        // Reset cache wanneer titel-element font/size verandert (responsief)
        charWidthCache = new Map();
        buildTitle(text, { intro: true });
        initialized = true;
        return;
    }
    morphTitleTo(text);
}

/**
 * Reset cache wanneer viewport breedte verandert (font-size kan wijzigen
 * via clamp() in CSS, dus charWidth's moeten opnieuw gemeten worden).
 */
if (typeof window !== 'undefined') {
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { charWidthCache = new Map(); }, 200);
    });
}
