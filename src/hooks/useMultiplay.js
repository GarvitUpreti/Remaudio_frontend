// src/hooks/useMultiplay.js
// Host publishes a timeline: "song X was at `position` seconds at server time `atServerTime`".
// Followers compute where playback should be now and steer their media toward it.
//
// Room-wide wait: if any device should be playing but its media time isn't moving (a YouTube ad,
// buffering, a slow song load), it reports "stalled". The host then pauses the room, and once
// everyone is ready it schedules a restart a moment ahead, so all devices start at the same instant.
import { useEffect, useRef } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { useSocket, clientId } from '../contexts/SocketContext';
import { syncFromMultiplay, leaveMultiplayRoom, setMultiplayDrift, setMultiplayStatus } from '../store/musicSlice';
import { getActiveMedia, mediaEvents } from '../utils/activeMedia';

export { AUDIO_ID } from '../utils/activeMedia';

const HEARTBEAT_MS = 2000;
const CORRECT_MS = 500;
const DRIFT_OK = 0.015; // s: below the ear's echo threshold (~20-30ms), leave it alone
const DRIFT_SEEK = 0.2; // s: too far to nudge, jump instead
const SEEK_ONLY_MIN = 0.06; // s: players without fine speed control (some YouTube) can only seek
const MAX_NUDGE = 0.1; // ±10% playbackRate cap, pitch is preserved by the browser
const STALL_MS = 1500; // should be playing, but time hasn't moved for this long => stalled
const GIVE_UP_MS = 30000; // a follower stalled this long stops holding the room (e.g. autoplay blocked)
const START_LEAD_MS = 400; // restart after a wait is scheduled this far ahead so everyone starts together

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

// Tracks whether media that should be playing is actually advancing.
export const createProgress = () => ({ pos: -1, at: 0 });
export const resetProgress = (p, now) => {
  p.pos = -1;
  p.at = now;
};
export const isStalled = (p, time, now) => {
  if (Math.abs(time - p.pos) > 0.05) {
    p.pos = time;
    p.at = now;
    return false;
  }
  return now - p.at > STALL_MS;
};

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

  // Host: publish on every media change plus a heartbeat; run the room-wide wait.
  useEffect(() => {
    if (!socket || !isActive || role !== 'host') return;

    let followersWaiting = 0;
    let selfStalled = false;
    let holding = false;
    let scheduled = null; // state of a scheduled restart, published until it starts
    let startTimer = null;
    const progress = createProgress();

    const currentState = () => {
      const media = getActiveMedia();
      const { currentSong, currentVolume, repeatMode, isPlaying: intent } = store.getState().music;
      return {
        song: currentSong,
        intent, // what the host wants; isPlaying is what's actually happening right now
        isPlaying: !!media && !media.paused && !holding,
        position: media?.currentTime ?? 0,
        atServerTime: serverNow(),
        volume: currentVolume,
        repeatMode,
        hold: holding,
        waiting: followersWaiting + (selfStalled ? 1 : 0),
      };
    };
    const send = () => socket.emit('playback_event', scheduled ?? currentState());

    const updateHold = () => {
      const media = getActiveMedia();
      const intent = store.getState().music.isPlaying;
      const shouldHold = intent && (followersWaiting > 0 || selfStalled);
      dispatch(setMultiplayStatus({ waitingFor: shouldHold ? followersWaiting + (selfStalled ? 1 : 0) : 0 }));
      if (shouldHold === holding) return;

      holding = shouldHold;
      clearTimeout(startTimer);
      scheduled = null;
      if (holding) {
        if (media && !selfStalled) media.pause(); // never pause our own ad: it has to finish
      } else if (media && intent) {
        // Everyone is ready: restart together a moment from now.
        media.pause();
        scheduled = { ...currentState(), isPlaying: true, atServerTime: serverNow() + START_LEAD_MS };
        startTimer = setTimeout(() => {
          scheduled = null;
          getActiveMedia()?.play().catch(() => {});
          resetProgress(progress, performance.now());
        }, START_LEAD_MS);
      }
      send();
    };

    const tick = () => {
      const media = getActiveMedia();
      const now = performance.now();
      const trying = !!media && store.getState().music.isPlaying && !media.paused && !scheduled;
      if (!trying) resetProgress(progress, now);
      selfStalled = trying && isStalled(progress, media.currentTime, now);
      updateHold();
    };

    const onMedia = (e) => {
      // Play pressed during a wait: stay paused until the room restarts together.
      if (e.type === 'play' && holding && !selfStalled) {
        getActiveMedia()?.pause();
        return;
      }
      send();
    };
    const onWaiting = ({ count }) => {
      followersWaiting = count;
      updateHold();
    };

    const events = ['play', 'pause', 'seeked', 'volumechange', 'loadeddata'];
    events.forEach((type) => mediaEvents.addEventListener(type, onMedia));
    socket.on('room_waiting', onWaiting);
    const heartbeat = setInterval(send, HEARTBEAT_MS);
    const ticker = setInterval(tick, CORRECT_MS);
    send();

    return () => {
      events.forEach((type) => mediaEvents.removeEventListener(type, onMedia));
      socket.off('room_waiting', onWaiting);
      clearInterval(heartbeat);
      clearInterval(ticker);
      clearTimeout(startTimer);
      dispatch(setMultiplayStatus({ waitingFor: 0 }));
    };
  }, [socket, isActive, role, store, serverNow, dispatch]);

  // Follower: converge redux + media onto the host timeline.
  useEffect(() => {
    if (!isActive) latestRef.current = null;
    if (!isActive || role !== 'follower') return;

    let reportedStalled = false;
    let stalledSince = 0;
    let autoplayBlocked = false;
    let startTimer = null;
    let startFor = null;
    const progress = createProgress();

    const report = (stalled) => {
      if (stalled === reportedStalled) return;
      reportedStalled = stalled;
      socket?.emit('member_status', { stalled });
    };

    const correct = () => {
      const s = latestRef.current;
      if (!s) return;
      const nowServer = serverNow();
      const nowLocal = performance.now();
      const expected = expectedPosition(s, nowServer);
      const intent = s.intent ?? s.isPlaying;

      const m = store.getState().music;
      if (
        m.currentSong?.id !== s.song?.id ||
        m.isPlaying !== intent ||
        m.currentVolume !== s.volume ||
        m.repeatMode !== s.repeatMode
      ) {
        dispatch(syncFromMultiplay({
          currentSong: s.song,
          currentVolume: s.volume,
          currentlyPlayingOn: expected,
          isPlaying: intent,
          repeatMode: s.repeatMode,
        }));
      }

      const media = getActiveMedia();
      const ready = !!media && media.readyState >= 2;

      // Stalled: the room wants to play, we're trying (or still loading), and time isn't moving.
      const trying = intent && (!ready || !media.paused);
      if (!trying) resetProgress(progress, nowLocal);
      const stalled = trying && isStalled(progress, media?.currentTime ?? 0, nowLocal);
      stalledSince = stalled ? stalledSince || nowLocal : 0;
      const gaveUp = stalled && nowLocal - stalledSince > GIVE_UP_MS;
      report(stalled && !gaveUp);
      dispatch(setMultiplayStatus({ waitingFor: s.hold ? s.waiting : 0, needsTap: gaveUp || autoplayBlocked }));

      // Leave a stalled player alone: an ad has to run to its end.
      if (stalled || !ready) {
        dispatch(setMultiplayDrift(null));
        return;
      }

      if (!s.isPlaying) {
        if (!media.paused) media.pause();
        media.playbackRate = 1;
        dispatch(setMultiplayDrift(null));
        if (Math.abs(media.currentTime - expected) > DRIFT_OK) media.currentTime = expected;
        return;
      }

      const offset = getOutputOffsetMs();

      // Scheduled start: wait at the start position, then start at exactly the agreed moment.
      if (nowServer < s.atServerTime) {
        if (!media.paused) media.pause();
        if (Math.abs(media.currentTime - s.position) > DRIFT_OK) media.currentTime = s.position;
        if (startFor !== s.atServerTime) {
          clearTimeout(startTimer);
          startFor = s.atServerTime;
          startTimer = setTimeout(() => {
            getActiveMedia()?.play().catch(() => {});
            resetProgress(progress, performance.now());
          }, Math.max(0, s.atServerTime - nowServer - offset));
        }
        return;
      }

      if (media.paused) {
        media.play().then(() => { autoplayBlocked = false; }, () => { autoplayBlocked = true; });
        resetProgress(progress, nowLocal);
      } else {
        autoplayBlocked = false;
      }
      if (media.paused || media.seeking) return; // position isn't meaningful until it settles
      const target = expected + offset / 1000;
      const drift = media.currentTime - target;
      dispatch(setMultiplayDrift(Math.round(drift * 1000)));

      // Learn how far behind our jumps land, so the next one lands on target.
      if (justSeekedRef.current) {
        justSeekedRef.current = false;
        seekLeadRef.current = Math.max(0, Math.min(0.5, seekLeadRef.current - drift * 0.5));
      }

      const seekOnly = media.fineRate === false;
      if (Math.abs(drift) > (seekOnly ? SEEK_ONLY_MIN : DRIFT_SEEK)) {
        media.currentTime = target + seekLeadRef.current;
        media.playbackRate = 1;
        justSeekedRef.current = true;
        resetProgress(progress, nowLocal);
      } else {
        media.playbackRate = !seekOnly && Math.abs(drift) > DRIFT_OK ? nudgeRate(drift) : 1;
      }
    };

    // Apply new host state immediately, then keep correcting drift.
    socket?.on('sync_state', correct);
    const timer = setInterval(correct, CORRECT_MS);
    return () => {
      socket?.off('sync_state', correct);
      clearInterval(timer);
      clearTimeout(startTimer);
      report(false);
      dispatch(setMultiplayStatus({ waitingFor: 0, needsTap: false }));
      const media = getActiveMedia();
      if (media) media.playbackRate = 1;
    };
  }, [socket, isActive, role, store, dispatch, serverNow]);
};
