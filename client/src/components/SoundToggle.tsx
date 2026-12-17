import { useSyncExternalStore } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { getIsMuted, subscribeToMuteChanges, toggleMute, unlockAudio } from '../utils/soundAlerts';

export default function SoundToggle() {
  const muted = useSyncExternalStore(subscribeToMuteChanges, getIsMuted, getIsMuted);

  const handleClick = async () => {
    await unlockAudio();
    toggleMute();
  };

  return (
    <button
      type="button"
      aria-pressed={!muted}
      aria-label={muted ? 'Unmute sound alerts' : 'Mute sound alerts'}
      onClick={() => void handleClick()}
      className="inline-flex items-center gap-1.5 rounded-full border border-current/20 px-3 py-2 text-xs font-medium text-current hover:bg-current/5"
    >
      {muted ? <VolumeX size={15}/> : <Volume2 size={15}/>}
      {muted ? 'Muted' : 'Sound On'}
    </button>
  );
}
