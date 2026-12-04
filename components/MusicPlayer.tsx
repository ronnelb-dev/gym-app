import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { Alert, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { MusicMiniPlayer } from '@/components/MusicMiniPlayer';
import { readMusicLibrary, saveMusicLibrary, type MusicLibrary, type MusicTrack } from '@/lib/musicLibrary';

type RepeatMode = 'off' | 'all' | 'one';
type MusicContextValue = {
  library: MusicLibrary;
  current: MusicTrack | null;
  queue: string[];
  shuffle: boolean;
  repeatMode: RepeatMode;
  status: ReturnType<typeof useAudioPlayerStatus>;
  player: ReturnType<typeof useAudioPlayer>;
  playTrack: (trackId: string, queueIds?: string[]) => Promise<void>;
  playPause: () => void;
  advance: (direction?: 1 | -1) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setLibraryAndSave: (next: MusicLibrary) => Promise<void>;
  setQueueAndPlay: (ids: string[], firstId?: string) => Promise<void>;
};
const Context = createContext<MusicContextValue | null>(null);
const PLAYBACK_KEY = 'kinetrek_music_playback_v1';
const musicDirectory = new Directory(Paths.document, 'music');

export function MusicProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [library, setLibrary] = useState<MusicLibrary>({ tracks: [], playlists: [] });
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [hydrated, setHydrated] = useState(false);
  const current = library.tracks.find((track) => track.id === currentId) ?? null;

  useEffect(() => {
    let mounted = true;
    void Promise.all([readMusicLibrary(), AsyncStorage.getItem(PLAYBACK_KEY)]).then(([value, saved]) => {
      if (!mounted) return;
      setLibrary(value);
      try {
        if (saved) {
          const playback = JSON.parse(saved) as { currentId?: string; queue?: string[]; shuffle?: boolean; repeatMode?: RepeatMode };
          const validIds = new Set(value.tracks.map((track) => track.id));
          setQueue(Array.isArray(playback.queue) ? playback.queue.filter((id) => validIds.has(id)) : []);
          setShuffle(playback.shuffle === true);
          setRepeatMode(playback.repeatMode === 'all' || playback.repeatMode === 'one' ? playback.repeatMode : 'off');
          if (playback.currentId && validIds.has(playback.currentId)) {
            const restoredTrack = value.tracks.find((track) => track.id === playback.currentId);
            if (restoredTrack?.uri && new File(restoredTrack.uri).exists) player.replace(restoredTrack.uri);
            setCurrentId(playback.currentId);
          }
        }
      } catch { /* Discard malformed playback metadata while preserving the library. */ }
      finally { setHydrated(true); }
    }).catch(() => setHydrated(true));
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
    return () => { mounted = false; };
  }, [player]);

  useEffect(() => {
    if (!hydrated) return;
    void AsyncStorage.setItem(PLAYBACK_KEY, JSON.stringify({ currentId, queue, shuffle, repeatMode }));
  }, [hydrated, currentId, queue, shuffle, repeatMode]);

  const setLibraryAndSave = useCallback(async (next: MusicLibrary) => {
    await saveMusicLibrary(next);
    setLibrary(next);
    const nextIds = new Set(next.tracks.map((track) => track.id));
    setQueue((currentQueue) => currentQueue.filter((id) => nextIds.has(id)));
    if (currentId && !nextIds.has(currentId)) {
      player.pause(); player.setActiveForLockScreen(false); setCurrentId(null);
    }
  }, [currentId, player]);

  const playTrack = useCallback(async (trackId: string, queueIds?: string[]) => {
    const track = library.tracks.find((item) => item.id === trackId);
    if (!track) return;
    try {
      musicDirectory.create({ idempotent: true, intermediates: true });
      if (!track.uri || !new File(track.uri).exists) throw new Error('This track is unavailable on this device. Re-import or relink its audio file first.');
      const nextQueue = queueIds?.filter((id) => library.tracks.some((item) => item.id === id)) ?? (queue.length ? queue : library.tracks.map((item) => item.id));
      if (queueIds) setQueue(nextQueue);
      else if (!queue.includes(trackId)) setQueue([trackId, ...nextQueue.filter((id) => id !== trackId)]);
      if (currentId !== trackId) player.replace(track.uri);
      setCurrentId(trackId);
      player.setActiveForLockScreen(true, { title: track.title, artist: track.artist });
      player.play();
    } catch (error) {
      Alert.alert('Unable to play audio', error instanceof Error ? error.message : 'This file may be unsupported or unavailable.');
    }
  }, [library, queue, currentId, player]);

  const advance = useCallback((direction: 1 | -1 = 1) => {
    if (!queue.length || !currentId) return;
    const index = queue.indexOf(currentId);
    const nextIndex = index + direction;
    if (nextIndex < 0) {
      if (repeatMode === 'all') void playTrack(queue[queue.length - 1]);
      else player.seekTo(0);
      return;
    }
    if (nextIndex >= queue.length) {
      if (repeatMode === 'all') void playTrack(queue[0]);
      else { player.pause(); player.seekTo(0); }
      return;
    }
    void playTrack(queue[nextIndex]);
  }, [queue, currentId, repeatMode, playTrack, player]);

  const finishHandled = useRef(false);
  useEffect(() => {
    if (!status.didJustFinish) { finishHandled.current = false; return; }
    if (!currentId || finishHandled.current) return;
    finishHandled.current = true;
    const timer = setTimeout(() => {
      if (repeatMode === 'one') { player.seekTo(0); player.play(); }
      else advance(1);
    }, 0);
    return () => clearTimeout(timer);
  }, [status.didJustFinish, currentId, repeatMode, player, advance]);

  const toggleShuffle = useCallback(() => {
    const next = !shuffle;
    setShuffle(next);
    if (!currentId) return;
    const remaining = queue.filter((id) => id !== currentId);
    if (next) {
      for (let i = remaining.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
      }
    } else {
      const canonical = library.tracks.map((track) => track.id).filter((id) => id !== currentId && remaining.includes(id));
      remaining.splice(0, remaining.length, ...canonical);
    }
    setQueue([currentId, ...remaining]);
  }, [shuffle, currentId, queue, library]);

  const setQueueAndPlay = useCallback(async (ids: string[], firstId = ids[0]) => {
    if (!firstId) return;
    setQueue(ids);
    await playTrack(firstId, ids);
  }, [playTrack]);

  const value = useMemo<MusicContextValue>(() => ({
    library, current, queue, shuffle, repeatMode, status, player, playTrack,
    playPause: () => status.playing ? player.pause() : current ? void playTrack(current.id) : undefined,
    advance, toggleShuffle, cycleRepeat: () => setRepeatMode((mode) => mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off'),
    setLibraryAndSave, setQueueAndPlay,
  }), [library, current, queue, shuffle, repeatMode, status, player, playTrack, advance, toggleShuffle, setQueueAndPlay, setLibraryAndSave]);

  return <Context.Provider value={value}><View style={{ flex: 1 }}>{children}<MusicMiniPlayer current={current} status={status} onPlayPause={() => status.playing ? player.pause() : current ? void playTrack(current.id) : undefined} onNext={() => advance(1)} /></View></Context.Provider>;
}

export function useMusicPlayer() {
  const value = useContext(Context);
  if (!value) throw new Error('useMusicPlayer must be used inside MusicProvider.');
  return value;
}
