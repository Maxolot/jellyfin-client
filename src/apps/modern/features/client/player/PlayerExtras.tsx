/* eslint-disable react/jsx-no-bind -- These controls dispatch local player actions. */
import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api';
import { EpisodeSummary, isProtectedEpisode } from '../spoilers';
import { interfacePreferenceKey, readInterfacePreferences } from '../interfacePreferences';
import { ItemFields } from '@jellyfin/sdk/lib/generated-client/models/item-fields';
import type { BaseItemDto, SessionInfoDto } from '@jellyfin/sdk/lib/generated-client';
import type { PlayerState } from 'types/playbackStopInfo';
import { useApi } from 'hooks/useApi';
import { playbackManager } from 'components/playback/playbackmanager';
import { SECOND } from './model';
import { LABELS } from '../labels';

export function SubtitleOffset({ run }: Readonly<{ run: (action: () => unknown) => void }>) {
    const [offset, setOffset] = useState(() => -(playbackManager.getPlayerSubtitleOffset() || 0));
    const change = (value: number) => {
        const next = Math.max(-120, Math.min(120, Math.round(value * 10) / 10));
        setOffset(next);
        run(() => playbackManager.setSubtitleOffset(-next));
    };
    return <section className='client-player-offset' aria-label='Décalage des sous-titres'><h3>Décalage des sous-titres</h3><p>Une valeur positive les affiche plus tard.</p><div><button type='button' aria-label='Sous-titres 0,1 seconde plus tôt' disabled={offset <= -120} onClick={() => change(offset - 0.1)}>−</button><output aria-live='polite'>{offset > 0 ? '+' : ''}{offset.toFixed(1)} s</output><button type='button' aria-label='Sous-titres 0,1 seconde plus tard' disabled={offset >= 120} onClick={() => change(offset + 0.1)}>+</button><button type='button' onClick={() => change(0)}>Réinitialiser</button></div></section>;
}

export function PlayerEpisodes({ item, nextId, play }: Readonly<{ item?: BaseItemDto; nextId?: string | null; play: (items: BaseItemDto[], start: number) => void }>) {
    const { api, user, __legacyApiClient__: client } = useApi();
    const { hideSpoilers } = readInterfacePreferences(interfacePreferenceKey(api?.basePath, user?.Id));
    const [season, setSeason] = useState(item?.SeasonId || '');
    const seasons = useQuery({
        queryKey: ['PlayerSeasons', api?.basePath, user?.Id, item?.SeriesId],
        enabled: !!api && !!user?.Id && !!item?.SeriesId,
        queryFn: async ({ signal }) => (await getShowApi(api!).getSeasons({ seriesId: item!.SeriesId!, userId: user!.Id }, { signal })).data.Items || []
    });
    const selected = season || seasons.data?.[0]?.Id;
    const episodes = useQuery({
        queryKey: ['PlayerEpisodes', api?.basePath, user?.Id, item?.SeriesId, selected, hideSpoilers],
        enabled: !!api && !!user?.Id && !!item?.SeriesId && !!selected,
        queryFn: async ({ signal }) => (await getShowApi(api!).getEpisodes({ seriesId: item!.SeriesId!, seasonId: selected, userId: user!.Id, isMissing: false, enableUserData: true, fields: hideSpoilers ? [ItemFields.Overview] : undefined }, { signal })).data.Items?.filter(episode => episode.LocationType !== 'Virtual') || []
    });
    if (seasons.isError || episodes.isError) {
        return <div role='alert'><p>Impossible de charger les épisodes.</p><button type='button' onClick={() => {
            void seasons.refetch();
            void episodes.refetch();
        }}>{LABELS.retry}</button></div>;
    }
    return <div className='client-player-episodes'><div className='client-player-season-list' aria-label='Saisons'>{seasons.data?.map(value => <button type='button' key={value.Id} aria-pressed={selected === value.Id} onClick={() => setSeason(value.Id || '')}>{value.Name}</button>)}</div>
        {(seasons.isLoading || episodes.isLoading) && <p role='status'>Chargement des épisodes…</p>}
        {episodes.data?.length === 0 && <p>Aucun épisode disponible dans cette saison.</p>}
        {episodes.data?.map((episode, index) => {
            const protect = isProtectedEpisode(hideSpoilers, episode, [item?.Id, nextId]);
            return <div key={episode.Id}><button type='button' className='client-player-episode' aria-current={episode.Id === item?.Id ? 'true' : undefined} onClick={() => play(episodes.data!, index)}>
                {episode.ImageTags?.Primary && client && <PlayerEpisodeArt source={client.getUrl(`Items/${episode.Id}/Images/Primary`, { maxWidth: 320, tag: episode.ImageTags.Primary })} protect={protect} />}
                <span><small>{episode.Id === item?.Id ? 'EN LECTURE · ' : ''}Épisode {episode.IndexNumber} {episode.UserData?.Played ? '· Vu' : ''}</small><strong>{episode.Name}</strong><small>{episode.RunTimeTicks ? `${Math.round(episode.RunTimeTicks / SECOND / 60)} min` : ''}</small></span>
            </button>{protect && <EpisodeSummary item={episode} protectedContent />}</div>;
        })}
    </div>;
}

function PlayerEpisodeArt({ source, protect }: Readonly<{ source: string; protect: boolean }>) {
    const image = <img className={protect ? 'client-spoiler-art' : undefined} loading='lazy' alt='' src={source} />;
    return protect ? <span className='client-player-episode-art'>{image}</span> : image;
}

function bitRate(value?: number | null) {
    return value !== undefined && value !== null && Number.isFinite(value) ? `${(value / 1000000).toFixed(2)} Mbit/s` : 'Non disponible';
}
/** The usual name of a picture size: 4K, 1080p… from the source's width and height. */
export function resolutionLabel(width?: number | null, height?: number | null) {
    if (!width || !height) return '';
    if (width >= 3800 || height >= 2100) return '4K';
    if (width >= 2500 || height >= 1400) return '1440p';
    if (width >= 1900 || height >= 1000) return '1080p';
    if (width >= 1260 || height >= 700) return '720p';
    return `${height}p`;
}

/** HDR10, DOVI… or nothing for standard dynamic range. */
function dynamicRange(range?: string | null, type?: string | null) {
    if (type && type !== 'SDR' && type !== 'Unknown') return type;
    return range === 'HDR' ? 'HDR' : '';
}

const TRANSCODE_REASONS: Record<string, string> = {
    ContainerNotSupported: 'conteneur non pris en charge', VideoCodecNotSupported: 'codec vidéo non pris en charge',
    AudioCodecNotSupported: 'codec audio non pris en charge', SubtitleCodecNotSupported: 'sous-titres à incruster',
    ContainerBitrateExceedsLimit: 'débit au-dessus de la limite', VideoBitrateNotSupported: 'débit vidéo trop élevé',
    AudioBitrateNotSupported: 'débit audio trop élevé', AudioChannelsNotSupported: 'canaux audio non pris en charge',
    VideoResolutionNotSupported: 'résolution non prise en charge', VideoRangeTypeNotSupported: 'HDR non pris en charge',
    VideoLevelNotSupported: 'niveau vidéo non pris en charge', VideoProfileNotSupported: 'profil vidéo non pris en charge',
    DirectPlayError: 'lecture directe impossible'
};

function methodLabel(method?: string | null) {
    if (method === 'DirectPlay') return 'Lecture directe';
    if (method === 'DirectStream') return 'Flux direct';
    if (method === 'Transcode') return 'Transcodage';
    return 'Mode inconnu';
}

export function PlayerTechnical({ itemId, state }: Readonly<{ itemId: string; state?: PlayerState }>) {
    const { __legacyApiClient__: client } = useApi();
    const [session, setSession] = useState<SessionInfoDto>();
    const [sample, setSample] = useState({ buffer: undefined as number | undefined, width: 0, height: 0, dropped: undefined as number | undefined, total: undefined as number | undefined, decoded: undefined as number | undefined, network: undefined as number | undefined });
    useEffect(() => {
        let active = true;
        let previous: { bytes: number; time: number; source: string } | undefined;
        const update = () => {
            const video = document.querySelector<HTMLVideoElement>('.videoPlayerContainer video');
            if (!video) return;
            const quality = video.getVideoPlaybackQuality?.();
            let buffer = 0;
            for (let i = 0; i < video.buffered.length; i++) {
                if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) >= video.currentTime) buffer = video.buffered.end(i) - video.currentTime;
            }
            const bytes = (video as HTMLVideoElement & { webkitVideoDecodedByteCount?: number }).webkitVideoDecodedByteCount;
            const now = performance.now();
            const decoded = bytes !== undefined && previous && previous.source === video.currentSrc && bytes >= previous.bytes && now > previous.time ? (bytes - previous.bytes) * 8000 / (now - previous.time) : undefined;
            previous = bytes === undefined ? undefined : { bytes, time: now, source: video.currentSrc };
            // eslint-disable-next-line compat/compat -- Optional timing API; older browsers keep the measurement unavailable.
            const resources = (performance.getEntriesByType?.('resource') || []) as PerformanceResourceTiming[];
            const fragments = itemId ? resources.filter(entry => {
                if (entry.responseEnd < now - 5000 || entry.transferSize <= 0 || entry.duration <= 0) return false;
                const path = new URL(entry.name, window.location.href).pathname.toLowerCase();
                return path.includes(`/videos/${itemId.toLowerCase()}/`) && /\.(?:ts|mp4|m4s)$/.test(path);
            }) : [];
            const transfer = fragments.reduce((sum, entry) => sum + entry.transferSize, 0);
            const elapsed = fragments.reduce((sum, entry) => sum + entry.duration, 0);
            const network = elapsed ? transfer * 8000 / elapsed : undefined;
            setSample({ buffer, width: video.videoWidth, height: video.videoHeight, dropped: quality?.droppedVideoFrames, total: quality?.totalVideoFrames, decoded, network });
        };
        const refreshSession = () => {
            if (!client || !itemId) return;
            client.getSessions({ deviceId: client.deviceId() }).then((sessions: SessionInfoDto[]) => {
                if (active) setSession(sessions.find(value => value.NowPlayingItem?.Id === itemId));
            }).catch(() => { if (active) setSession(undefined); });
        };
        update();
        refreshSession();
        const timer = window.setInterval(update, 1000);
        const serverTimer = window.setInterval(refreshSession, 5000);
        return () => {
            active = false;
            window.clearInterval(timer);
            window.clearInterval(serverTimer);
        };
    }, [client, itemId]);
    const source = state?.MediaSource;
    const transcode = session?.TranscodingInfo;
    const video = source?.MediaStreams?.find(stream => stream.Type === 'Video');
    const audioIndex = state?.PlayState?.AudioStreamIndex ?? source?.DefaultAudioStreamIndex;
    const audio = source?.MediaStreams?.find(stream => stream.Type === 'Audio' && stream.Index === audioIndex);
    const method = session?.PlayState?.PlayMethod || state?.PlayState?.PlayMethod;
    const groups: [string, [string, string][]][] = [
        ['Image', [
            ['Affichée', sample.width ? `${sample.width} × ${sample.height}` : 'Non disponible'],
            ['Source', [video?.Width && video.Height ? `${video.Width} × ${video.Height}` : '', video?.Codec?.toUpperCase(), video?.VideoRangeType || video?.VideoRange].filter(Boolean).join(' · ') || 'Non disponible'],
            ['Audio', [audio?.Codec?.toUpperCase(), audio?.ChannelLayout || (audio?.Channels ? `${audio.Channels} canaux` : ''), audio?.Language].filter(Boolean).join(' · ') || 'Non disponible'],
            ['Conteneur', source?.Container?.toUpperCase() || 'Non disponible']
        ]],
        ['Débits', [
            ['Du média', bitRate(source?.Bitrate)],
            ['Envoyé par le serveur', bitRate(transcode?.Bitrate)],
            ['Reçu (5 s)', bitRate(sample.network)],
            ['Vidéo décodée (1 s)', bitRate(sample.decoded)]
        ]],
        ['Lecture', [
            ['Tampon', sample.buffer === undefined ? 'Non disponible' : `${sample.buffer.toFixed(1)} s`],
            ['Images perdues', sample.dropped === undefined ? 'Non disponible' : `${sample.dropped} sur ${sample.total ?? '—'}`]
        ]],
        ...(transcode ? [['Transcodage', [
            ['Vers', [transcode.VideoCodec, transcode.AudioCodec].filter(Boolean).join(' · ').toUpperCase() || 'Non disponible'],
            ['Accélération', transcode.HardwareAccelerationType && transcode.HardwareAccelerationType !== 'none' ? transcode.HardwareAccelerationType.toUpperCase() : 'Aucune (processeur)'],
            ['Raisons', transcode.TranscodeReasons?.map(reason => TRANSCODE_REASONS[reason] || reason).join(', ') || 'Aucune signalée'],
            ['Avancement', transcode.CompletionPercentage == null ? 'Non disponible' : `${transcode.CompletionPercentage.toFixed(1)} %`]
        ]] as [string, [string, string][]]] : [])
    ];
    const quality = [resolutionLabel(video?.Width, video?.Height), dynamicRange(video?.VideoRange, video?.VideoRangeType),
        video?.Codec?.toUpperCase(), audio?.ChannelLayout].filter(Boolean) as string[];
    return <div className='client-player-technical'>
        <p className='client-player-quality'>
            {quality.map(entry => <span key={entry}>{entry}</span>)}
            <strong data-method={method || 'unknown'}>{methodLabel(method)}</strong>
        </p>
        {groups.map(([title, rows]) => <section key={title}>
            <h3>{title}</h3>
            <dl>{rows.map(([name, value]) => <React.Fragment key={name}><dt>{name}</dt><dd>{value}</dd></React.Fragment>)}</dl>
        </section>)}
        <p className='client-player-hint'>Le média et le serveur annoncent leur débit. Réception sur les fragments des cinq dernières secondes et décodage sur une seconde : mesures disponibles selon le navigateur.</p>
    </div>;
}

/* eslint-enable react/jsx-no-bind */
