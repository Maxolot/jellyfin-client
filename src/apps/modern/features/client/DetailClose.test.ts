import { describe, expect, it } from 'vitest';

import { detailOrigin, originName } from './DetailClose';

describe('closing a chain of titles', () => {
    it('stays hidden when « Retour » already leads to the page the visit started from', () => {
        expect(detailOrigin({ returnTo: '/client?view=films', returnState: null })).toBeUndefined();
        expect(detailOrigin(null)).toBeUndefined();
    });

    it('walks back past titles and people to the first page', () => {
        const films = { returnTo: '/client?view=films&mode=library', returnState: { restoreFocus: true } };
        const person = { returnTo: '/client?id=a', returnState: films };
        const title = { returnTo: '/client/person/p', returnState: person };
        expect(detailOrigin({ returnTo: '/client?id=b', returnState: title })).toEqual({ to: '/client?view=films&mode=library', state: { restoreFocus: true } });
    });

    it('goes home when the start was not recorded', () => {
        expect(detailOrigin({ returnTo: '/client?id=a', returnState: null })).toEqual({ to: '/client', state: null });
    });

    it('names the page it returns to', () => {
        expect(originName('/client')).toBe('l’accueil');
        expect(originName('/client?view=series')).toBe('Séries');
        expect(originName('/client/folders/f1')).toBe('le dossier');
    });
});
