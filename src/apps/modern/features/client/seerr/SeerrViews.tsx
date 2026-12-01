/* eslint-disable react/jsx-no-bind -- These controls belong to the current request form. */
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { FollowCatalogAction, sharedCatalogItems, useSharedCatalog } from '../sharedCatalog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import './seerr.scss';

import Artwork from '../Artwork';
import { CompactRequest } from '../requests/RequestInline';
import { useRefreshRequestProgress } from '../requests/queries';
import ClientDialog from '../ClientDialog';
import DetailExtras from '../DetailExtras';
import ClientSkeleton from '../ClientSkeleton';
import DetailSynopsis from '../DetailSynopsis';
import HeroArtwork from '../HeroArtwork';
import ClientIcon from '../ClientIcon';
import DetailClose from '../DetailClose';
import TrailerAction from '../trailers/TrailerAction';
import { withLocalAvailability, externalIdentity, externalTrailers, catalogueItem, providerKey, canRequest, imageUrl, localMatch, mediaLabel, orderedRequestSeasons, requestableSeasons, requestLabel, requestQuotaLabel, requestSeasonNumbersLabel,
    releaseLabel, type ExternalMedia, type MediaRequest, type MediaType, type Quota, type Results, type SeerrIdentity } from './model';
import { canRequestSeasons, isRecommendable, useLocalIdentities, useLocalSeasons, useSeerrDetail } from './queries';
import { useSeerr } from './SeerrContext';
import { SettingCard, StatusBadge, Toggle } from '../ui/controls';
import seerrLogo from '../settings/logos/seerr.svg';
import { ListAction } from '../folders/FolderPicker';

import { useApi } from 'hooks/useApi';
import SourceBadge from './SourceBadge';
import { useMovieLanguages, useMovieSource, useSeasonLanguages, useSeasonSources, type SourceLanguage, type SourceStatus } from './sources';
import { ActionButton, ActionLink } from '../ui';
import { LABELS } from '../labels';

export function SeerrSettings() {
    const seerr = useSeerr();
    const { user } = useApi();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    let badge = <StatusBadge tone='off'>Indisponible</StatusBadge>;
    if (seerr.status.isFetching) badge = <StatusBadge tone='busy'>Vérification…</StatusBadge>;
    else if (seerr.connected) badge = <StatusBadge tone='ok'>Connecté</StatusBadge>;
    else if (seerr.status.data?.enabled) badge = <StatusBadge tone='warning'>À reconnecter</StatusBadge>;
    if (!seerr.enabled) badge = <StatusBadge tone='off'>Désactivé</StatusBadge>;
    let hint = 'Le service de demandes n’est pas encore installé sur ce serveur.';
    if (seerr.connected) hint = 'Connecté avec votre compte : les découvertes et vos demandes apparaissent dans le catalogue.';
    else if (seerr.status.data?.enabled) hint = 'Le service existe, mais votre compte n’est pas encore relié.';
    if (!seerr.enabled) hint = 'Seuls les titres de votre bibliothèque sont affichés.';
    return <div className='client-controls'>
        <SettingCard title='Découvertes et demandes' scope='browser' aside={<>{badge}<img className='client-setting-logo' src={seerrLogo} alt='' /></>}
            description='Proposé par Seerr : des titres absents de la bibliothèque, à demander en un clic.'>
            <Toggle label='Enrichir le catalogue avec Seerr' hint={hint} checked={seerr.enabled} disabled={!seerr.permitted} onChange={seerr.setEnabled} />
            {seerr.enabled && !seerr.connected && <div className='client-settings-actions'><button type='button' className='client-settings-button' disabled={busy} onClick={async () => {
                setBusy(true);
                setError('');
                try {
                    if (seerr.status.data?.enabled && !seerr.status.data.authenticated) await seerr.reconnect();
                    else await seerr.status.refetch();
                } catch {
                    setError('La connexion automatique n’est pas disponible. Vérifiez que votre compte existe dans Seerr, puis réessayez.');
                } finally { setBusy(false); }
            }}>{busy ? 'Connexion…' : 'Vérifier la connexion'}</button></div>}
            {error && <p className='client-setting-note is-error' role='alert'>{error}</p>}
            {user?.Policy?.IsAdministrator && <p className='client-setting-note'>Installation et adresse de Seerr : <Link to='/client?view=settings&section=serveur-demandes'>Serveur › Demandes</Link>.</p>}
        </SettingCard>
    </div>;
}

function requestState({ data, identity, is4k, selected, permissions, quotaData, quotaReady, pending }: { data: ExternalMedia; identity: SeerrIdentity; is4k: boolean; selected: number[]; permissions: number; quotaData: Quota | undefined; quotaReady: boolean; pending: boolean }) {
    const info = data.mediaInfo;
    const state = is4k ? info?.status4k : info?.status;
    const seasons = requestableSeasons(data, is4k);
    const currentQuota = quotaData?.[identity.type === 'movie' ? 'movie' : 'tv'];
    const remaining = currentQuota?.remaining ?? Math.max(0, (currentQuota?.limit || 0) - (currentQuota?.used || 0));
    const cost = identity.type === 'movie' ? 1 : selected.length;
    const permitted = canRequest(permissions, identity.type, is4k);
    const restricted = currentQuota?.restricted || (!!currentQuota?.limit && cost > remaining);
    const filmRequested = identity.type === 'movie' && [2, 3, 5, 6].includes(state || 0);
    const validSelection = identity.type === 'movie' || (selected.length > 0 && selected.every(number => seasons.some(season => season.seasonNumber === number)));
    const disabled = state === 6 || !permitted || !quotaReady || restricted || filmRequested || !validSelection || pending;
    return { info, state, currentQuota, remaining, permitted, restricted, filmRequested, disabled };
}

function SeasonPicker({ data, is4k, selected, disabled, sources, toggle, selectAll }: Readonly<{ data: ExternalMedia; is4k: boolean; selected: number[]; disabled: boolean; sources?: Record<number, SourceStatus>; toggle: (number: number) => void; selectAll: (numbers: number[]) => void }>) {
    const seasons = orderedRequestSeasons(requestableSeasons(data, is4k));
    const everything = seasons.length > 1 && selected.length < seasons.length;
    return <fieldset disabled={disabled}><legend>Choisir les saisons à compléter{everything && <button type='button' className='client-text-button' onClick={() => selectAll(seasons.map(entry => entry.seasonNumber))}>Tout sélectionner</button>}</legend><div className='client-request-seasons'>{orderedRequestSeasons(data.seasons).map(season => {
        const available = seasons.some(entry => entry.seasonNumber === season.seasonNumber);
        const seasonInfo = data.mediaInfo?.seasons?.find(entry => entry.seasonNumber === season.seasonNumber);
        let label = mediaLabel({ status: is4k ? seasonInfo?.status4k : seasonInfo?.status });
        if (!available && label === 'À demander') {
            if (season.seasonNumber === 0) label = 'Non disponible à la demande';
            else label = season.episodeCount === 0 ? 'À venir' : 'Déjà demandée';
        }
        const name = season.seasonNumber === 0 ? 'Épisodes spéciaux' : `Saison ${season.seasonNumber}`;
        const poster = imageUrl(season.posterPath) || imageUrl(data.posterPath);
        let episodes = 'Date à venir';
        if (season.episodeCount) {
            episodes = `${season.episodeCount} épisode${season.episodeCount > 1 ? 's' : ''}`;
        }
        return <button type='button' className='client-season-card' key={season.seasonNumber} disabled={!available} aria-pressed={selected.includes(season.seasonNumber)} aria-label={`${name}, ${episodes}, ${label}`} onClick={() => toggle(season.seasonNumber)}>
            <span className='client-season-poster'>{poster ? <Artwork source={poster} /> : <span className='client-season-fallback'>{season.seasonNumber}</span>}<i className='client-request-check' aria-hidden='true' /><em>{label}</em></span>
            <strong>{name}</strong><small>{episodes}</small>{available && <SourceBadge status={sources?.[season.seasonNumber]} compact />}
        </button>;
    })}</div></fieldset>;
}

function QuotaNotice({ label, loaded, restricted, error, onRetry }: Readonly<{ label: string; loaded: boolean; restricted: boolean; error: boolean; onRetry: () => void }>) {
    return <>{loaded && <p className='client-request-quota'>{label}</p>}{restricted && <p role='status'>Votre quota ne permet pas cette sélection.</p>}{error && <p role='alert'>Impossible de vérifier le quota. <button className='client-text-button' onClick={onRetry}>{LABELS.retry}</button></p>}</>;
}

// « Pas encore disponibles » d'abord et par défaut : c'est ce qu'on vient vérifier.
const REQUEST_FILTERS = [['unavailable', 'Pas encore disponibles'], ['all', 'Toutes'], ['pending', 'En attente'], ['processing', 'En préparation'], ['available', 'Disponibles'], ['failed', 'Échecs']] as const;

function RequestHistory({ entries }: { readonly entries: MediaRequest[] }) {
    // Completed requests are already shown as available seasons: only open ones are listed.
    const open = entries.filter(entry => entry.status !== 5);
    if (!open.length) return null;
    return <div className='client-request-history'>{open.map(entry => <p key={entry.id}>{entry.is4k ? '4K · ' : ''}{entry.seasons?.length ? `${requestSeasonNumbersLabel(entry.seasons.map(season => season.seasonNumber))} · ` : ''}{requestLabel(entry.status)}</p>)}</div>;
}

export function AvailabilityAction({ identity: supplied, localItem }: Readonly<{ identity?: SeerrIdentity; localItem?: BaseItemDto }>) {
    const seerr = useSeerr();
    const identity = supplied || (localItem && externalIdentity(localItem));
    if (!seerr.connected || !identity) return null;
    // A local movie is already downloaded: nothing left to request.
    if (localItem && localItem.Type !== 'Series') return null;
    return <ClientDialog key={`${identity.type}-${identity.id}`} label='Disponibilité' title='Disponibilité et demandes' subtitle={localItem?.Name || ''} buttonClassName='client-button client-availability-action'><RequestPanel identity={identity} localItem={localItem} /></ClientDialog>;
}

type InitialSeason = { number: number; quality: 'standard' | '4k' };

export function RequestDialog({ item, open, onClose, initialSeason }: Readonly<{ item: BaseItemDto; open: boolean; onClose: () => void; initialSeason?: InitialSeason }>) {
    const identity = externalIdentity(item);
    if (!identity) return null;
    return <ClientDialog controlled={{ open, onClose }} label='Demander des saisons' title='Saisons et demandes' subtitle={item.Name || ''}>{open
        && <RequestPanel identity={identity} localItem={item} initialSeason={initialSeason} />}</ClientDialog>;
}

export function RequestPanel({ identity, localItem, initialSeason }: Readonly<{ identity: SeerrIdentity; localItem?: BaseItemDto; initialSeason?: InitialSeason }>) {
    const seerr = useSeerr();
    const detail = useSeerrDetail(identity.type, identity.id);
    const localSeasons = useLocalSeasons(localItem);
    if (!seerr.connected) return null;
    if (detail.isPending || (localItem?.Type === 'Series' && localSeasons.isPending)) return <section className='client-request-panel'><ClientSkeleton layout='request' count={6} contained label='Chargement des disponibilités…' /></section>;
    if (!detail.data) {
        return <section className='client-request-panel'><p>Les disponibilités ne peuvent pas être vérifiées.</p><ActionButton onClick={() => {
            void detail.refetch();
        }}>{LABELS.retry}</ActionButton></section>;
    }
    if (localItem?.Type === 'Series' && localSeasons.isError) {
        return <section className='client-request-panel'><p>Les saisons présentes dans votre bibliothèque ne peuvent pas être vérifiées.</p><ActionButton onClick={() => {
            void localSeasons.refetch();
        }}>{LABELS.retry}</ActionButton></section>;
    }
    return <RequestForm identity={identity} data={withLocalAvailability(detail.data, localItem, localSeasons.data)} initialSeason={initialSeason} />;
}

/** Source lookups for the open request dialog: per requestable season for a series, once for a film. */
function useRequestSources(identity: SeerrIdentity, data: ExternalMedia, is4k: boolean, movieWanted: boolean) {
    const imdbId = data.externalIds?.imdbId;
    const requestable = requestableSeasons(data, is4k).map(season => season.seasonNumber);
    const seasonSources = useSeasonSources(identity.type === 'tv' ? imdbId : undefined, requestable);
    const movieSource = useMovieSource(identity.type === 'movie' ? imdbId : undefined, movieWanted);
    return { seasonSources, movieSource };
}

function RequestForm({ identity, data, initialSeason }: Readonly<{ identity: SeerrIdentity; data: ExternalMedia; initialSeason?: InitialSeason }>) {
    const seerr = useSeerr();
    const cache = useQueryClient();
    const refreshProgress = useRefreshRequestProgress();
    const initial4k = initialSeason?.quality === '4k';
    const preselected = initialSeason?.number;
    const [is4k, set4k] = useState(initial4k);
    const [selected, setSelected] = useState<number[]>([]);
    const [confirm, setConfirm] = useState(false);
    const quota = useQuery({ queryKey: [...seerr.root, 'Quota', seerr.me.data?.id], enabled: seerr.connected,
        retry: false, staleTime: 15000, queryFn: ({ signal }) => seerr.call<Quota>(`Api/user/${seerr.me.data!.id}/quota`, signal) });
    const mutation = useMutation({ mutationFn: async () => {
        if (!canRequest(seerr.permissions, identity.type, is4k)) throw new Error('Vous ne pouvez pas demander ce contenu.');
        const body: { mediaType: MediaType; mediaId: number; is4k: boolean; seasons?: number[] } = { mediaType: identity.type, mediaId: identity.id, is4k };
        if (identity.type === 'tv') body.seasons = selected;
        const result = await seerr.call<MediaRequest>('Api/request', undefined, body);
        if (!Number.isSafeInteger(result.id)) throw new Error('Le serveur n’a pas confirmé la demande. Actualisez son statut avant de réessayer.');
        return result;
    }, retry: false, onSuccess: async () => {
        setConfirm(false);
        setSelected([]);
        await Promise.all([cache.invalidateQueries({ queryKey: seerr.root }), refreshProgress()]);
    }, onError: () => { void cache.invalidateQueries({ queryKey: [...seerr.root, 'Detail'] }); } });
    useEffect(() => {
        setSelected(preselected == null || is4k !== initial4k ? [] : [preselected]);
        setConfirm(false);
    }, [identity.id, identity.type, initial4k, is4k, preselected]);
    const { info, state, currentQuota, remaining, permitted, restricted, filmRequested, disabled } = requestState({ data, identity, is4k, selected, permissions: seerr.permissions, quotaData: quota.data, quotaReady: quota.isSuccess, pending: mutation.isPending });
    const { seasonSources, movieSource } = useRequestSources(identity, data, is4k, !filmRequested && !!permitted);
    const quotaLabel = requestQuotaLabel(identity.type, remaining, !!currentQuota?.limit);
    const seasonCount = data.seasons?.filter(season => season.seasonNumber > 0).length || 0;
    const countLabel = `${seasonCount} saison${seasonCount > 1 ? 's' : ''}`;
    const seasonCountLabel = identity.type === 'tv' && seasonCount > 0 ? countLabel : '';
    return <section className='client-request-panel' aria-label='Disponibilité et demandes'><header className='client-request-banner'>{imageUrl(data.backdropPath, true) && <Artwork className='client-request-backdrop' source={imageUrl(data.backdropPath, true)} eager />}<div className='client-request-banner-copy'>{imageUrl(data.posterPath) && <span className='client-request-poster'><Artwork source={imageUrl(data.posterPath)} eager /></span>}<div><h2>{data.title || data.name}</h2><p>{[releaseLabel(data.releaseDate || data.firstAirDate), seasonCountLabel].filter(Boolean).join(' · ')}</p></div></div><span className='client-request-side'><span className='client-request-status'>{mediaLabel({ status: state })}</span><SourceBadge status={movieSource} variant='pill' /></span></header>
        {canRequest(seerr.permissions, identity.type, true) && <button type='button' role='switch' className='client-switch client-request-quality' aria-checked={is4k} disabled={mutation.isPending} onClick={() => set4k(!is4k)}><i aria-hidden='true' />Version 4K</button>}
        {identity.type === 'tv' && <SeasonPicker data={data} is4k={is4k} selected={selected} disabled={mutation.isPending || !permitted} sources={seasonSources} toggle={number => {
            setConfirm(false);
            setSelected(previous => previous.includes(number) ? previous.filter(value => value !== number) : [...previous, number]);
        }} selectAll={numbers => {
            setConfirm(false);
            setSelected(numbers);
        }} />}
        {!permitted && <p>Votre compte peut consulter ce contenu mais ne peut pas le demander.</p>}
        <QuotaNotice label={quotaLabel} loaded={!!currentQuota} restricted={!!restricted} error={quota.isError} onRetry={() => { void quota.refetch(); }} />
        {!filmRequested && (!confirm ? <ActionButton disabled={disabled} onClick={() => setConfirm(true)} icon='plus'>{identity.type === 'tv' ? 'Demander la sélection' : 'Demander ce film'}</ActionButton> :
            <div className='client-request-confirm'><p>Demander <strong>{data.title || data.name}</strong>{identity.type === 'tv' ? ` · ${requestSeasonNumbersLabel(selected)}` : ''}{is4k ? ' en 4K' : ''} ?</p><p>Le serveur appliquera la qualité configurée et les éventuelles règles de validation.</p><ActionButton variant='primary' disabled={disabled} onClick={() => mutation.mutate()}>{mutation.isPending ? 'Envoi…' : 'Confirmer la demande'}</ActionButton><ActionButton disabled={mutation.isPending} onClick={() => setConfirm(false)}>{LABELS.cancel}</ActionButton></div>)}
        {mutation.isSuccess && <p role='status'>Demande enregistrée. Retrouvez son avancement dans Mon espace.</p>}
        {mutation.isError && <p role='alert'>{mutation.error.message}</p>}
        <CompactRequest identity={identity} />
        <RequestHistory entries={info?.requests || []} />
    </section>;
}

/** A title not yet downloaded only has online trailers, played in the dialog. */
const noTrailerPlayback = () => undefined;

export function ExternalDetail({ id, row, image }: Readonly<{ id: string; row: (title: string, items: BaseItemDto[]) => React.ReactNode; image: (item: BaseItemDto, backdrop?: boolean) => string }>) {
    const identity = externalIdentity({ Id: id });
    const seerr = useSeerr();
    const detail = useSeerrDetail(identity?.type, identity?.id);
    const shared = useSharedCatalog();
    const local = useLocalIdentities(seerr.connected);
    const location = useLocation();
    const navigation = location.state as { returnTo?: string; returnState?: object } | null;
    const back = navigation?.returnTo || '/client';
    const backState = { ...navigation?.returnState, restoreFocus: true };
    const saved = sharedCatalogItems(shared.data || [], []).find(entry => entry.Id === id);
    if (saved && (!seerr.connected || detail.isError)) return <section className='client-settings'><Link className='client-back' to={back} state={backState}><ClientIcon name='back' />Retour</Link><h1>{saved.Name}</h1><p>{saved.Overview}</p><p>Les demandes sont temporairement indisponibles.</p><div className='client-actions'><ListAction item={saved} /><FollowCatalogAction item={saved} /></div></section>;
    if (!seerr.connected) return <section className='client-settings'><Link className='client-back' to={back} state={backState}><ClientIcon name='back' />Retour</Link><h1>Découvertes et demandes</h1><p>Activez la connexion aux demandes pour retrouver cette fiche.</p><SeerrSettings /></section>;
    if (detail.isPending) return <section className='client-detail-pending'><Link className='client-back' to={back} state={backState}><ClientIcon name='back' />Retour</Link><ClientSkeleton layout='detail' label='Chargement de la fiche…' /></section>;
    if (!detail.data || !identity) {
        return <section className='client-settings'><Link className='client-back' to={back} state={backState}><ClientIcon name='back' />Retour</Link><p role='status'>{detail.isError ? 'La fiche ne peut pas être chargée.' : 'Chargement de la fiche…'}</p>{detail.isError && <ActionButton onClick={() => {
            void detail.refetch();
        }}>{LABELS.retry}</ActionButton>}</section>;
    }
    const data = detail.data;
    const match = localMatch(data, identity.type, local.data || []);
    return <><section className='client-hero client-detail client-external-detail'><HeroArtwork source={imageUrl(data.backdropPath, true)} /><div className='client-detail-readability' aria-hidden='true' /><Link className='client-back' to={back} state={backState}><ClientIcon name='back' />Retour</Link><DetailClose /><div className='client-hero-copy'><span className='client-eyebrow'>{match ? 'Dans votre bibliothèque' : mediaLabel(data.mediaInfo)}</span><h1>{data.title || data.name}</h1><p className='client-meta'>{[releaseLabel(data.releaseDate || data.firstAirDate), ...(data.genres || []).map(genre => genre.name)].filter(Boolean).join(' · ')}</p><ExternalSource data={data} identity={identity} owned={!!match} /><DetailSynopsis key={identity.id} overview={data.overview} /><div className='client-actions'><TrailerAction item={{ Id: id, Name: data.title || data.name, Type: identity.type === 'tv' ? 'Series' : 'Movie', LocalTrailerCount: 0, RemoteTrailers: externalTrailers(data) }} backdrop={imageUrl(data.backdropPath, true)} play={noTrailerPlayback} />{match && <ActionLink variant='primary' state={{ returnTo: location.pathname + location.search, returnState: location.state }} to={`/client?id=${match.Id}`} icon='play'>Voir dans ma bibliothèque</ActionLink>}<AvailabilityAction identity={identity} localItem={match} /><ListAction item={match || catalogueItem(data, identity.type, [])} /><FollowCatalogAction circle item={catalogueItem(data, identity.type, [])} remote={data} /></div><CompactRequest identity={identity} /></div></section><ExternalRecommendations identity={identity} local={local.data || []} row={row} data={data} image={image} /></>;
}

function ExternalSource({ data, identity, owned }: Readonly<{ data: ExternalMedia; identity: SeerrIdentity; owned: boolean }>) {
    const wanted = !owned && ![2, 3, 4, 5, 6].includes(data.mediaInfo?.status || 0);
    const imdbId = data.externalIds?.imdbId;
    const status = useMovieSource(identity.type === 'movie' ? imdbId : undefined, wanted);
    const languages = useMovieLanguages(identity.type === 'movie' ? imdbId : undefined, wanted);
    if (identity.type === 'tv') return <SeriesSources data={data} />;
    return <SourceBadge status={status} languages={languages} variant='meta' />;
}

/** One badge for a series page: sources for the seasons that can still be requested, with the language tags found. */
function SeriesSources({ data, missing = false, inline = false }: Readonly<{ data: ExternalMedia; missing?: boolean; inline?: boolean }>) {
    const requestable = requestableSeasons(data, false).map(season => season.seasonNumber);
    const imdbId = data.externalIds?.imdbId;
    const statuses = useSeasonSources(imdbId, requestable);
    const tags = useSeasonLanguages(imdbId, requestable);
    const values = Object.values(statuses || {});
    let status: SourceStatus | undefined;
    if (values.includes('found')) status = 'found';
    else if (values.includes('pending')) status = 'pending';
    else if (values.includes('unknown')) status = 'unknown';
    else if (values.length && values.every(value => value === 'empty')) status = 'empty';
    const languages = (['multi', 'vf', 'vostfr'] as SourceLanguage[]).filter(tag => Object.values(tags).some(list => list.includes(tag)));
    let prefix: string | undefined;
    if (missing) prefix = requestable.length > 1 ? 'Saisons manquantes' : 'Saison manquante';
    // On a library page the downloaded files already carry the language tags; only the source state is added.
    // Beside the season count, only the source state is added: the missing seasons are already listed.
    return <SourceBadge status={status} languages={missing || inline ? [] : languages} variant='meta' prefix={prefix} />;
}

/** Same badge on the page of a series already in the library, for its missing seasons. */
export function LocalSeriesSources({ item, inline = false }: Readonly<{ item: BaseItemDto; inline?: boolean }>) {
    const seerr = useSeerr();
    const enabled = canRequestSeasons(item, seerr.connected);
    const identity = enabled ? externalIdentity(item) : undefined;
    const detail = useSeerrDetail(identity?.type, identity?.id, false);
    const localSeasons = useLocalSeasons(enabled ? item : undefined);
    if (!identity || !detail.data || localSeasons.isPending || localSeasons.isError) return null;
    return <SeriesSources data={withLocalAvailability(detail.data, item, localSeasons.data)} missing={!inline} inline={inline} />;
}

function ExternalRecommendations({ identity, local, row, data, image }: Readonly<{ identity: SeerrIdentity; local: BaseItemDto[]; row: (title: string, items: BaseItemDto[]) => React.ReactNode; data: ExternalMedia; image: (item: BaseItemDto, backdrop?: boolean) => string }>) {
    const seerr = useSeerr();
    const query = useQuery({ queryKey: [...seerr.root, 'Recommendations', identity.type, identity.id],
        enabled: seerr.connected, retry: false, staleTime: 300000,
        queryFn: ({ signal }) => seerr.call<Results<ExternalMedia>>(`Api/${identity.type}/${identity.id}/recommendations?language=fr&page=1`, signal) });
    const items = (query.data?.results || []).filter(isRecommendable).map(media => catalogueItem(media, identity.type, local));
    const item = catalogueItem(data, identity.type, local);
    if (identity.type === 'movie') {
        item.ProviderIds = { ...item.ProviderIds, TmdbCollection: data.collection ? String(data.collection.id) : '' };
        return <><DetailExtras item={item} similar={items} image={image} />{query.isPending && <ClientSkeleton layout='row' label='Chargement des titres associés…' />}</>;
    }
    return <>{query.isPending && <ClientSkeleton layout='row' label='Chargement des titres associés…' />}{row('Dans le même esprit', items)}</>;
}

function TrackedRequest({ entry, local }: { readonly entry: MediaRequest; readonly local: BaseItemDto[] }) {
    const location = useLocation();
    const type = entry.type || entry.media.mediaType || 'movie';
    const detail = useSeerrDetail(type, entry.media.tmdbId);
    if (!entry.media.tmdbId) return null;
    const media: ExternalMedia = detail.data || { id: entry.media.tmdbId };
    const item = catalogueItem(media, type, local);
    const name = media.title || media.name || 'Chargement du titre…';
    const status = entry.media.status === 4 ? 'Partiellement disponible' : requestLabel(entry.status);
    const details = entry.seasons?.length ? `Saisons ${entry.seasons.map(season => season.seasonNumber).join(', ')} · ${status}` : status;
    return <Link to={`/client?id=${item.Id}`} state={{ returnTo: location.pathname + location.search, returnState: location.state }}
        className='client-tracked-request' data-client-focus={`request-${entry.id}`} aria-label={`${name} · ${details}`}>
        <span className='client-tracked-art'><Artwork source={imageUrl(media.posterPath)} /><strong className='client-tracked-title'>{name}</strong></span>
        <small>{details}</small><ClientIcon name='next' />
    </Link>;
}
export function RequestTracking() {
    const seerr = useSeerr();
    const [page, setPage] = useState(0);
    const [filter, setFilter] = useState<string>('unavailable');
    const local = useLocalIdentities(seerr.connected);
    const query = useQuery({ queryKey: [...seerr.root, 'Requests', page, filter], enabled: seerr.connected,
        refetchInterval: 20000, retry: false, queryFn: ({ signal }) => seerr.call<Results<MediaRequest>>(`Api/request?take=12&skip=${page * 12}&sort=modified&filter=${filter}&requestedBy=${seerr.me.data!.id}`, signal) });
    const refreshed = useRef('');
    const cache = useQueryClient();
    const missing = (query.data?.results || []).filter(entry => entry.status === 5 || entry.media.status === 5)
        .filter(entry => !local.data?.some(item => providerKey(item) === `${entry.type || entry.media.mediaType || 'movie'}:${entry.media.tmdbId}`))
        .map(entry => entry.media.tmdbId).sort((a, b) => (a || 0) - (b || 0)).join(',');
    useEffect(() => {
        if (!local.isSuccess || !missing || refreshed.current === missing) return;
        refreshed.current = missing;
        void cache.invalidateQueries({ queryKey: [...seerr.root, 'LocalIdentities'] });
    }, [local.isSuccess, missing, cache, seerr.root]);
    if (!seerr.connected) return null;
    return <section className='client-request-tracking'><header><h2>Mes demandes</h2></header>
        <div className='client-request-filters' role='group' aria-label='Filtrer mes demandes'>{REQUEST_FILTERS.map(([value, label]) => <button key={value} type='button' aria-pressed={filter === value} onClick={() => {
            setFilter(value);
            setPage(0);
        }}>{label}</button>)}</div>
        {query.isPending && <ClientSkeleton layout='list' count={3} contained label='Chargement de vos demandes…' />}{query.isError && <p role='alert'>Les demandes ne peuvent pas être chargées. <button className='client-text-button' onClick={() => {
            void query.refetch();
        }}>{LABELS.retry}</button></p>}
        <div className='client-request-list'>{query.data?.results.map(entry => <TrackedRequest key={entry.id} entry={entry} local={local.data || []} />)}</div>
        {query.data?.results.length === 0 && <p>Aucune demande dans cette sélection.</p>}
        <div className='client-pagination'><ActionButton disabled={!page} onClick={() => setPage(value => value - 1)}>Précédent</ActionButton><span>Page {page + 1}</span><ActionButton disabled={!query.data || (page + 1) * 12 >= (query.data.pageInfo?.results || 0)} onClick={() => setPage(value => value + 1)}>Suivant</ActionButton></div>
    </section>;
}

/* eslint-enable react/jsx-no-bind */
