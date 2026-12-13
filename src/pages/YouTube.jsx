import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { FiYoutube, FiPlay, FiUsers, FiClock, FiSkipBack, FiSkipForward, FiList } from 'react-icons/fi';
import { setCurrentSong, setIsPlaying, playNextSong, playPreviousSong } from '../store/musicSlice';
import { parseYouTubeLink, youtubeSong, loadPlaylistIds } from '../utils/youtube';
import { YOUTUBE_SLOT_ID } from '../components/YouTubeDock';

const RECENT_KEY = 'youtubeRecent';
const MAX_RECENT = 8;
const loadRecent = () => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch {
    return [];
  }
};

// Play YouTube links through YouTube's own player; in a Multiplay room the host's choice plays everywhere.
const YouTube = () => {
  const dispatch = useDispatch();
  const { currentSong, multiplay } = useSelector((state) => state.music);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [recent, setRecent] = useState(loadRecent);
  const [loadingList, setLoadingList] = useState(false);

  const isFollower = multiplay.isActive && multiplay.role === 'follower';
  const isYouTubePlaying = !!currentSong?.youtubeId;

  const playSong = (song) => {
    dispatch(setCurrentSong(song));
    dispatch(setIsPlaying(true));
  };

  // Recent entries are keyed by playlist id for playlists, video id otherwise.
  const remember = (entry) => {
    const key = (r) => r.listId || r.videoId;
    const updated = [entry, ...recent.filter((r) => key(r) !== key(entry))].slice(0, MAX_RECENT);
    setRecent(updated);
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  };

  // Play a video, or a playlist (starting at the linked video if there is one).
  const start = async ({ videoId, listId }, title = '') => {
    setError('');
    if (listId) {
      setLoadingList(true);
      let ids = await loadPlaylistIds(listId);
      setLoadingList(false);
      if (ids?.length) {
        let index = videoId ? ids.indexOf(videoId) : 0;
        if (index === -1) {
          ids = [videoId, ...ids]; // linked video is past the ~200 the player lists
          index = 0;
        }
        playSong(youtubeSong(ids[index], null, { listId, ids, index }));
        remember({ videoId: ids[index], listId, title, count: ids.length });
        return;
      }
      if (!videoId) {
        setError("This playlist can't be played here: it's private, removed, or an auto-generated mix.");
        return;
      }
      setError("Couldn't load the playlist, so playing just this video.");
    }
    playSong(youtubeSong(videoId, title || null));
    remember({ videoId, listId: null, title });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsed = parseYouTubeLink(link);
    if (!parsed) {
      setError("That doesn't look like a YouTube link.");
      return;
    }
    setLink('');
    start(parsed);
  };

  const playlist = currentSong?.playlist;
  const jumpTo = (index) => playSong(youtubeSong(playlist.ids[index], null, { ...playlist, index }));

  // Remember titles once the player knows them.
  const videoId = currentSong?.youtubeId;
  const title = currentSong?.name;
  useEffect(() => {
    if (!videoId || title === 'YouTube video') return;
    setRecent((list) => {
      if (!list.some((r) => r.videoId === videoId && r.title !== title)) return list;
      const updated = list.map((r) => (r.videoId === videoId ? { ...r, title } : r));
      localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
      return updated;
    });
  }, [videoId, title]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-red-950/40 to-black px-4 py-6 sm:p-6 pb-32 text-white">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="text-center">
          <h1 className="text-3xl sm:text-4xl font-bold flex items-center justify-center gap-3">
            <FiYoutube className="text-red-500" /> YouTube
          </h1>
          <p className="text-gray-300 mt-2">Paste a YouTube video or playlist link and play it here, or for your whole Multiplay room.</p>
          <p className="mt-3 inline-block text-sm font-medium text-orange-300 bg-orange-500/10 border border-orange-500/30 rounded-full px-4 py-1">
            🦁 Using Brave Browser Recommended
          </p>
        </div>

        {isFollower ? (
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 text-center text-blue-200">
            <FiUsers className="inline mr-2" />
            You're following a room: the host chooses what plays.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="flex-1 bg-white/10 border border-white/20 rounded-lg px-4 py-3 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <button
              type="submit"
              disabled={!link.trim() || loadingList}
              className="bg-red-600 hover:bg-red-700 disabled:bg-gray-600 rounded-lg px-6 py-3 font-semibold flex items-center justify-center gap-2"
            >
              <FiPlay /> {loadingList ? 'Loading playlist…' : 'Play'}
            </button>
          </form>
        )}
        {error && <p className="text-red-400 text-sm">{error}</p>}

        {multiplay.isActive && multiplay.waitingFor > 0 && (
          <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-3 text-yellow-200 text-sm flex items-center gap-2">
            <FiClock className="flex-shrink-0" />
            Room paused: waiting for {multiplay.waitingFor} device{multiplay.waitingFor > 1 ? 's' : ''} (ad or
            buffering). Everyone restarts together when it's done.
          </div>
        )}
        {isFollower && multiplay.needsTap && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm">
            Your browser blocked playback. Tap the video once to start it; it will sync automatically.
          </div>
        )}

        {/* The player docks here (it's owned by the music player so it keeps playing across pages). */}
        {isYouTubePlaying ? (
          <div id={YOUTUBE_SLOT_ID} className="w-full aspect-video rounded-xl bg-black" />
        ) : (
          <div className="w-full aspect-video rounded-xl border-2 border-dashed border-white/20 flex items-center justify-center text-gray-400">
            Nothing playing from YouTube yet
          </div>
        )}

        {playlist && (
          <div className="bg-white/5 border border-white/10 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold flex items-center gap-2">
                <FiList /> Playlist · {playlist.index + 1} of {playlist.ids.length}
              </h2>
              {!isFollower && (
                <div className="flex gap-2">
                  <button onClick={() => dispatch(playPreviousSong())} className="p-2 rounded-lg bg-white/10 hover:bg-white/20" title="Previous">
                    <FiSkipBack />
                  </button>
                  <button onClick={() => dispatch(playNextSong())} className="p-2 rounded-lg bg-white/10 hover:bg-white/20" title="Next">
                    <FiSkipForward />
                  </button>
                </div>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto space-y-1 pr-1">
              {playlist.ids.map((id, i) => (
                <button
                  key={`${id}-${i}`}
                  onClick={() => jumpTo(i)}
                  disabled={isFollower}
                  className={`w-full flex items-center gap-3 p-2 rounded-lg text-left ${
                    i === playlist.index ? 'bg-red-600/30 border border-red-500/40' : 'hover:bg-white/10'
                  } disabled:cursor-default`}
                >
                  <span className="w-8 text-xs text-gray-400 text-right">{i + 1}</span>
                  <img src={`https://i.ytimg.com/vi/${id}/default.jpg`} alt="" loading="lazy" className="w-16 aspect-video object-cover rounded" />
                  <span className="text-sm truncate">
                    {i === playlist.index ? currentSong.name : i < playlist.index ? 'Played' : 'Up next'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {multiplay.isActive ? (
          <p className="text-sm text-gray-400 text-center">
            Ads on any device pause the whole room until they finish, so everyone stays in sync.
          </p>
        ) : (
          <p className="text-sm text-gray-400 text-center">
            Want friends to hear it too? <Link to="/multiplay" className="text-red-300 underline">Start a Multiplay room</Link>, then play a link here.
          </p>
        )}

        {!isFollower && recent.length > 0 && (
          <div>
            <h2 className="text-lg font-semibold mb-3">Recently played</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {recent.map((r) => (
                <button
                  key={r.listId || r.videoId}
                  onClick={() => start({ videoId: r.videoId, listId: r.listId }, r.title)}
                  disabled={loadingList}
                  className="text-left bg-white/5 hover:bg-white/10 rounded-lg overflow-hidden"
                >
                  <img src={`https://i.ytimg.com/vi/${r.videoId}/mqdefault.jpg`} alt="" className="w-full aspect-video object-cover" />
                  <p className="text-xs p-2 truncate">
                    {r.listId && <span className="text-red-300">Playlist ({r.count}) · </span>}
                    {r.title || r.videoId}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default YouTube;
