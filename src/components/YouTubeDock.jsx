// The YouTube player. Mounted by MusicPlayer while a YouTube song is current, so playback survives
// page changes. It sits in the YouTube page's #youtube-slot when that page is open, and floats
// in a corner otherwise (YouTube requires the player to stay visible, at least 200x200).
import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useStore } from 'react-redux';
import { useLocation } from 'react-router-dom';
import { loadYouTubeApi, YouTubeMedia } from '../utils/youtube';
import { setYouTubeMedia } from '../utils/activeMedia';
import { setCurrentSongName, playNextSong } from '../store/musicSlice';

export const YOUTUBE_SLOT_ID = 'youtube-slot';

// Load another video into the existing player, autoplaying only if the app wants playback.
const switchTo = (media, id, playing) => {
  media.videoId = id;
  media.load(id, playing);
};

const YouTubeDock = ({ videoId, onReady }) => {
  const containerRef = useRef(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const dispatch = useDispatch();
  const location = useLocation();
  const [slotRect, setSlotRect] = useState(null);

  const store = useStore();
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;
  const mediaRef = useRef(null);

  // Player lifecycle: one YT.Player for as long as YouTube songs keep playing.
  useEffect(() => {
    let player = null;
    let timer = null;
    let cancelled = false;
    let titledFor = null;
    // YT.Player replaces the element it gets, so give it one React doesn't manage.
    const target = document.createElement('div');
    containerRef.current.appendChild(target);

    loadYouTubeApi().then((YT) => {
      if (cancelled) return;
      const initialId = videoIdRef.current;
      player = new YT.Player(target, {
        videoId: initialId,
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0 },
        events: {
          onReady: () => {
            const media = new YouTubeMedia(player);
            media.videoId = initialId;
            mediaRef.current = media;
            setYouTubeMedia(media);
            timer = setInterval(() => {
              media.tick();
              const id = media.videoId;
              const title = media.loaded && titledFor !== id && player.getVideoData?.()?.title;
              if (title) {
                titledFor = id;
                dispatch(setCurrentSongName({ id: `yt:${id}`, name: title }));
              }
            }, 250);
            onReadyRef.current?.(media);
            // The song may have changed while the player was loading.
            if (videoIdRef.current !== initialId) switchTo(media, videoIdRef.current, store.getState().music.isPlaying);
          },
          onStateChange: (e) => mediaRef.current?.onState(e.data),
          // 100/101/150: removed, private or not embeddable. Skip it (followers wait for the host).
          onError: () => {
            const { multiplay, currentSong } = store.getState().music;
            const isFollower = multiplay.isActive && multiplay.role === 'follower';
            if (!isFollower && currentSong?.playlist) dispatch(playNextSong({ skip: true }));
          },
        },
      });
    });

    const container = containerRef.current;
    return () => {
      cancelled = true;
      clearInterval(timer);
      mediaRef.current = null;
      setYouTubeMedia(null);
      onReadyRef.current?.(null);
      player?.destroy?.();
      container.innerHTML = '';
    };
  }, [dispatch, store]);

  // Next video: load it into the existing player.
  useEffect(() => {
    const media = mediaRef.current;
    if (media && media.videoId !== videoId) switchTo(media, videoId, store.getState().music.isPlaying);
  }, [videoId, store]);

  // Follow the YouTube page's slot (position and size) whenever it's on screen.
  useEffect(() => {
    let observed = null;
    const observer = new ResizeObserver(() => update());
    const update = () => {
      const slot = document.getElementById(YOUTUBE_SLOT_ID);
      if (slot && slot !== observed) {
        observer.observe(slot);
        observed = slot;
      }
      setSlotRect(slot ? slot.getBoundingClientRect() : null);
    };
    update();
    const frame = requestAnimationFrame(update); // the page's slot may render after this route change
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
      observer.disconnect();
    };
  }, [location.pathname]);

  const style = slotRect
    ? { top: slotRect.top, left: slotRect.left, width: slotRect.width, height: slotRect.height }
    : { right: 16, bottom: 104, width: 'min(320px, calc(100vw - 32px))', height: 200 };

  return (
    <div
      ref={containerRef}
      style={style}
      className="fixed z-40 rounded-lg overflow-hidden shadow-2xl bg-black border border-gray-700"
    />
  );
};

export default YouTubeDock;
