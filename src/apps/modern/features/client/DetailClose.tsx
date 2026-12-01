import React from 'react';
import { Link, useLocation } from 'react-router-dom';

import ClientIcon from './ClientIcon';

/** What a card leaves in the history state: where « Retour » goes, and that page's own state. */
export type ReturnState = { returnTo?: string; returnState?: ReturnState | null; restoreFocus?: boolean };

const PAGES: Record<string, string> = {
    home: 'l’accueil', films: 'Films', series: 'Séries', recent: 'Nouveautés', tonight: 'Ce soir', search: 'la recherche',
    mine: 'Mon espace', collections: 'les collections', requests: 'les demandes', settings: 'les paramètres'
};

/** A title or a person: pages reached from a card, that « Retour » walks back one at a time. */
export function isDetailPath(path: string) {
    return /[?&]id=/.test(path) || path.includes('/client/person/');
}

/** The page the visit started from, before the first title or person was opened; none when « Retour » already goes there. */
export function detailOrigin(state: ReturnState | null | undefined) {
    if (!state?.returnTo || !isDetailPath(state.returnTo)) return undefined;
    let to = state.returnTo;
    let next = state.returnState;
    while (isDetailPath(to)) {
        if (!next?.returnTo) return { to: '/client', state: null };
        to = next.returnTo;
        next = next.returnState;
    }
    return { to, state: next ?? null };
}

export function originName(path: string) {
    if (path.includes('/client/folders/')) return 'le dossier';
    const view = new URLSearchParams(path.split('?')[1] || '').get('view') || 'home';
    return PAGES[view] || 'la page de départ';
}

/** « × » beside « Retour » after a few titles in a row: back to where the visit started, in one step. */
export default function DetailClose({ className = 'client-close' }: Readonly<{ className?: string }>) {
    const origin = detailOrigin(useLocation().state as ReturnState | null);
    if (!origin) return null;
    const label = `Fermer et revenir à ${originName(origin.to)}`;
    return <Link className={className} to={origin.to} state={{ ...origin.state, restoreFocus: true }} aria-label={label} title={label}>
        <ClientIcon name='close' />
    </Link>;
}
