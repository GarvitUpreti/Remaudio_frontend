// One place to reach "whatever is playing": the <audio> element, or the YouTube player
// (wrapped to look like a media element, see utils/youtube.js).
export const AUDIO_ID = 'remaudio-audio';

// Media events from either source, re-dispatched here so listeners don't care which one is active.
export const mediaEvents = new EventTarget();
export const MEDIA_EVENTS = ['play', 'pause', 'seeked', 'volumechange', 'loadeddata', 'timeupdate', 'ended'];

// <audio> events don't bubble, but they do pass through the capture phase.
MEDIA_EVENTS.forEach((type) =>
  document.addEventListener(
    type,
    (e) => e.target.id === AUDIO_ID && mediaEvents.dispatchEvent(new Event(type)),
    true,
  ),
);

let youtubeMedia = null;
export const setYouTubeMedia = (media) => {
  youtubeMedia = media;
};

export const getActiveMedia = () => youtubeMedia ?? document.getElementById(AUDIO_ID);
