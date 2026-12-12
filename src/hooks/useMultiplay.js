// src/hooks/useMultiplay.js
// Host publishes a timeline: "song X was at `position` seconds at server time `atServerTime`".
// Followers compute where playback should be now and steer their <audio> toward it.
import { useEffect, useRef } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { useSocket, clientId } from '../contexts/SocketContext';
import { syncFromMultiplay, leaveMultiplayRoom, setMultiplayDrift } from '../store/musicSlice';

export const AUDIO_ID = 'remaudio-audio';
const HEARTBEAT_MS = 2000;
const CORRECT_MS = 500;
const DRIFT_OK = 0.015; // s: below the ear's echo threshold (~20-30ms), leave it alone
const DRIFT_SEEK = 0.2; // s: too far to nudge, jump instead
const MAX_NUDGE = 0.1; // ±10% playbackRate cap, pitch is preserved by the browser

const getAudio = () => document.getElementById(AUDIO_ID);

// Per-device output delay compensation, set by ear on the Multiplay page and kept on this device.
// Positive = this device's speaker is late, so play that much earlier (e.g. Bluetooth).
const OFFSET_KEY = 'multiplayOutputOffsetMs';
export const getOutputOffsetMs = () => Number(localStorage.getItem(OFFSET_KEY)) || 0;
export const setOutputOffsetMs = (ms) => localStorage.setItem(OFFSET_KEY, String(ms));

// Where the host's playback is at server time `now`.
export const expectedPosition = (s, now) =>
  s.isPlaying ? s.position + (now - s.atServerTime) / 1000 : s.position;

// Proportional catch-up: close the gap over ~1s, capped at ±MAX_NUDGE. drift > 0 = ahead.
export const nudgeRate = (drift) => 1 - Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, drift));

export const useMultiplay = () => {
  const { socket, serverNow } = useSocket();
  const dispatch = useDispatch();
  const store = useStore();
  const { isActive, role, roomId } = useSelector((state) => state.music.multiplay);
  const latestRef = useRef(null); // last host state received
  const seekLeadRef = useRef(0.1); // s: learned time a seek takes to land on this device
  const justSeekedRef = useRef(false);

  // Always listen, so a state sent right on join isn't missed before role is set.
  useEffect(() => {
    if (!socket) return;
    const onState = (s) => { latestRef.current = s; };
    const onClosed = (data) => {
      latestRef.current = null;
      dispatch(leaveMultiplayRoom());
      alert(`Room was closed: ${data?.reason || 'Host disconnected'}`);
    };
    socket.on('sync_state', onState);
    socket.on('room_closed', onClosed);
    return () => {
      socket.off('sync_state', onState);
      socket.off('room_closed', onClosed);
    };
  }, [socket, dispatch]);

  // Rejoin the same room after a reconnect (new socket id).
  useEffect(() => {
    if (!socket || !isActive) return;
    const rejoin = async () => {
      try {
        const res = await socket.timeout(5000).emitWithAck('join_room', { roomId, role, clientId });
        if (res.success) return;
        dispatch(leaveMultiplayRoom());
        alert(`Lost the room: ${res.message}`);
      } catch {
        // timed out: next reconnect will retry
      }
    };
    socket.io.on('reconnect', rejoin);
    return () => socket.io.off('reconnect', rejoin);
  }, [socket, isActive, role, roomId, dispatch]);

  // Host: publish on every media change plus a heartbeat.
  useEffect(() => {
    if (!socket || !isActive || role !== 'host') return;

    const send = () => {
      const audio = getAudio();
      const { currentSong, currentVolume, repeatMode } = store.getState().music;
      socket.emit('playback_event', {
        song: currentSong,
        isPlaying: !!audio && !audio.paused,
        position: audio?.currentTime ?? 0,
        atServerTime: serverNow(),
        volume: currentVolume,
        repeatMode,
      });
    };
    const onMedia = (e) => e.target.id === AUDIO_ID && send();
    const events = ['play', 'pause', 'seeked', 'volumechange', 'loadeddata'];

    // Media events don't bubble, but they do pass through the capture phase.
    events.forEach((ev) => document.addEventListener(ev, onMedia, true));
    const heartbeat = setInterval(send, HEARTBEAT_MS);
    send();

    return () => {
      events.forEach((ev) => document.removeEventListener(ev, onMedia, true));
      clearInterval(heartbeat);
    };
  }, [socket, isActive, role, store, serverNow]);

  // Follower: converge redux + <audio> onto the host timeline.
  useEffect(() => {
    if (!isActive) latestRef.current = null;
    if (!isActive || role !== 'follower') return;

    const correct = () => {
      const s = latestRef.current;
      if (!s) return;
      const expected = expectedPosition(s, serverNow());

      const m = store.getState().music;
      if (
        m.currentSong?.id !== s.song?.id ||
        m.isPlaying !== s.isPlaying ||
        m.currentVolume !== s.volume ||
        m.repeatMode !== s.repeatMode
      ) {
        dispatch(syncFromMultiplay({
          currentSong: s.song,
          currentVolume: s.volume,
          currentlyPlayingOn: expected,
          isPlaying: s.isPlaying,
          repeatMode: s.repeatMode,
        }));
      }

      const audio = getAudio();
      if (!audio || audio.readyState < 2) return; // not loaded yet

      if (!s.isPlaying) {
        if (!audio.paused) audio.pause();
        audio.playbackRate = 1;
        dispatch(setMultiplayDrift(null));
        if (Math.abs(audio.currentTime - expected) > DRIFT_OK) audio.currentTime = expected;
        return;
      }

      if (audio.paused) audio.play().catch(() => {}); // autoplay blocked: retried next tick
      if (audio.paused || audio.seeking) return; // position isn't meaningful until it settles
      const target = expected + getOutputOffsetMs() / 1000;
      const drift = audio.currentTime - target;
      dispatch(setMultiplayDrift(Math.round(drift * 1000)));

      // Learn how far behind our jumps land, so the next one lands on target.
      if (justSeekedRef.current) {
        justSeekedRef.current = false;
        seekLeadRef.current = Math.max(0, Math.min(0.5, seekLeadRef.current - drift * 0.5));
      }

      if (Math.abs(drift) > DRIFT_SEEK) {
        audio.currentTime = target + seekLeadRef.current;
        audio.playbackRate = 1;
        justSeekedRef.current = true;
      } else {
        audio.playbackRate = Math.abs(drift) > DRIFT_OK ? nudgeRate(drift) : 1;
      }
    };

    // Apply new host state immediately, then keep correcting drift.
    socket?.on('sync_state', correct);
    const timer = setInterval(correct, CORRECT_MS);
    return () => {
      socket?.off('sync_state', correct);
      clearInterval(timer);
      const audio = getAudio();
      if (audio) audio.playbackRate = 1;
    };
  }, [socket, isActive, role, store, dispatch, serverNow]);
};
