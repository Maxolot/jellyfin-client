import { useSyncExternalStore } from 'react';

import useClientMediaQuery from './useClientMediaQuery';

/** « Animations » in Apparence: follow the device's accessibility setting, or override it either way. */
export type MotionPreference = 'system' | 'full' | 'reduced';

const QUERY = '(prefers-reduced-motion: reduce)';
let current: MotionPreference = 'system';
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** Applies the choice to the scripts and, through `data-client-motion` on the root, to the stylesheets. */
export function setMotionPreference(next: MotionPreference) {
    if (typeof document !== 'undefined') {
        if (next === 'system') delete document.documentElement.dataset.clientMotion;
        else document.documentElement.dataset.clientMotion = next;
    }
    if (next === current) return;
    current = next;
    for (const listener of listeners) listener();
}

export function systemReducesMotion() {
    return typeof matchMedia === 'function' && matchMedia(QUERY).matches;
}

/** Whether animations should be reduced right now, for code that runs outside React rendering. */
export function prefersReducedMotion() {
    if (current === 'system') return systemReducesMotion();
    return current === 'reduced';
}

export function useReducedMotion() {
    const system = useClientMediaQuery(QUERY);
    const preference = useSyncExternalStore(subscribe, () => current, () => current);
    return preference === 'system' ? system : preference === 'reduced';
}
