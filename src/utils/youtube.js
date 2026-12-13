// YouTube support through YouTube's official IFrame Player API (nothing is downloaded or stored).
import { mediaEvents } from './activeMedia';

// Parses a YouTube link into { videoId, listId } (either may be null; null result = not YouTube).
// Accepts watch?v=, youtu.be/, /shorts/, /embed/, /live/, /playlist?list=, music.youtube.com, or a bare id.
export const parseYouTubeLink = (input) => {
  const text = (input || '').trim();
  if (/^[\w-]{11}$/.test(text)) return { videoId: text, listId: null };
  let videoId = null;
  let listId = null;
  try {
    const url = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') videoId = url.pathname.slice(1, 12);
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      videoId = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/)?.[1];
    } else return null;
    listId = url.searchParams.get('list');
  } catch {
    return null;
  }
  videoId = videoId && /^[\w-]{11}$/.test(videoId) ? videoId : null;
  listId = listId && /^[\w-]{10,}$/.test(listId) ? listId : null;
  return videoId || listId ? { videoId, listId } : null;
};

export const parseYouTubeId = (input) => parseYouTubeLink(input)?.videoId ?? null;

// A song object the rest of the app (player, Multiplay) can carry around.
// `playlist` ({ listId, ids, index }) makes next/previous walk the YouTube playlist.
export const youtubeSong = (videoId, title, playlist = null) => ({
  id: `yt:${videoId}`,
  youtubeId: videoId,
  name: title || 'YouTube video',
  artist: 'YouTube',
  audioURL: null,
  duration: null,
  coverImgURL: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  playlist,
});

const PLAYLIST_TIMEOUT_MS = 8000;

// Video ids of a public/unlisted playlist (up to ~200), read through a muted, never-played helper
// player; null if YouTube won't load it (private, auto-generated mixes, removed).
export const loadPlaylistIds = async (listId) => {
  const YT = await loadYouTubeApi();
  return new Promise((resolve) => {
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:200px;height:200px;';
    const target = document.createElement('div');
    holder.appendChild(target);
    document.body.appendChild(holder);

    let player = null;
    let poll = null;
    let done = false;
    const finish = (ids) => {
      if (done) return;
      done = true;
      clearInterval(poll);
      clearTimeout(timeout);
      player?.destroy?.();
      holder.remove();
      resolve(ids);
    };
    const timeout = setTimeout(() => finish(null), PLAYLIST_TIMEOUT_MS);

    player = new YT.Player(target, {
      playerVars: { listType: 'playlist', list: listId, mute: 1 },
      events: {
        onReady: () => {
          poll = setInterval(() => {
            const ids = player.getPlaylist?.();
            if (ids?.length) finish(ids);
          }, 200);
        },
        onError: () => finish(null),
      },
    });
  });
};

let apiPromise = null;
export const loadYouTubeApi = () =>
  (apiPromise ??= new Promise((resolve) => {
    if (window.YT?.Player) return resolve(window.YT);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(script);
  }));

const STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 };

// Wraps a YT.Player so it looks like an <audio> element to MusicPlayer and useMultiplay.
// "paused" means "not trying to play": during an ad or buffering it is NOT paused, it's stalled
// (trying to play while the video time doesn't move), which is what the room-wide wait detects.
export class YouTubeMedia {
  constructor(player) {
    this.player = player;
    this.wantPlay = false;
    this.seekPending = false;
    this.loaded = false;
    // Some players accept fine speeds (1.05x) for smooth catch-up; otherwise sync corrects by seeking.
    const rates = player.getAvailablePlaybackRates?.() || [1];
    this.fineRate = rates.some((r) => Math.round(r * 100) % 25 !== 0);
  }

  emit(type) {
    mediaEvents.dispatchEvent(new Event(type));
  }

  get state() {
    return this.player.getPlayerState?.();
  }

  get currentTime() {
    return this.player.getCurrentTime?.() || 0;
  }

  set currentTime(seconds) {
    this.seekPending = true;
    this.player.seekTo(seconds, true);
  }

  get duration() {
    return this.player.getDuration?.() || 0;
  }

  get paused() {
    return !this.wantPlay || this.state === STATE.PAUSED || this.state === STATE.ENDED;
  }

  get seeking() {
    return this.seekPending || this.state === STATE.BUFFERING;
  }

  get readyState() {
    return this.duration > 0 ? 4 : 0;
  }

  play() {
    this.wantPlay = true;
    this.player.playVideo();
    return Promise.resolve();
  }

  pause() {
    this.wantPlay = false;
    this.player.pauseVideo();
  }

  get volume() {
    return (this.player.getVolume?.() ?? 100) / 100;
  }

  set volume(value) {
    this.player.setVolume(Math.round(value * 100));
    this.emit('volumechange');
  }

  get playbackRate() {
    return this.player.getPlaybackRate?.() ?? 1;
  }

  set playbackRate(rate) {
    if (!this.fineRate && rate !== 1) return;
    if (this.playbackRate !== rate) this.player.setPlaybackRate(rate);
  }

  // Switch to another video in the same player (no iframe reload).
  load(videoId, autoplay) {
    this.loaded = false;
    this.seekPending = false;
    this.wantPlay = autoplay;
    if (autoplay) this.player.loadVideoById(videoId);
    else this.player.cueVideoById(videoId);
  }

  // From the player's onStateChange.
  onState(state) {
    if ((state === STATE.PLAYING || state === STATE.PAUSED) && this.seekPending) {
      this.seekPending = false;
      this.emit('seeked');
    }
    if (state === STATE.PLAYING) this.emit('play');
    else if (state === STATE.PAUSED) this.emit('pause');
    else if (state === STATE.ENDED) {
      this.wantPlay = false;
      this.emit('ended');
    }
  }

  // Called every 250ms: time updates, plus "loaded" once the duration is known.
  tick() {
    if (!this.loaded && this.duration > 0) {
      this.loaded = true;
      this.emit('loadeddata');
    }
    this.emit('timeupdate');
  }
}
