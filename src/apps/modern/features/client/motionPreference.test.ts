import { afterEach, describe, expect, it, vi } from 'vitest';

import { prefersReducedMotion, setMotionPreference } from './motionPreference';

function systemReduces(reduce: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce') }));
}

describe('motion preference', () => {
    afterEach(() => {
        setMotionPreference('system');
        vi.unstubAllGlobals();
    });

    it('follows the device by default', () => {
        systemReduces(true);
        expect(prefersReducedMotion()).toBe(true);
        systemReduces(false);
        expect(prefersReducedMotion()).toBe(false);
    });

    it('overrides the device either way and marks the root for the stylesheets', () => {
        systemReduces(true);
        setMotionPreference('full');
        expect(prefersReducedMotion()).toBe(false);
        expect(document.documentElement.dataset.clientMotion).toBe('full');
        systemReduces(false);
        setMotionPreference('reduced');
        expect(prefersReducedMotion()).toBe(true);
        setMotionPreference('system');
        expect(document.documentElement.dataset.clientMotion).toBeUndefined();
    });
});
