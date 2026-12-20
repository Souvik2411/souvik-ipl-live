import { Link } from 'react-router';
import type { UserDTO } from '@ipl/shared';
import { playChime, unlockAudio, useAudioUnlocked, useMuted } from '../lib/sound';
import type { SocketStatus } from '../realtime/useSocket';

export function Logo() {
  return (
    <span className="text-lg">
      <strong className="font-black">IPL</strong> Live
    </span>
  );
}

function StreamPill({ status }: { status: SocketStatus }) {
  const live = status === 'open';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
        live ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
      }`}
      role="status"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${live ? 'animate-live-dot bg-emerald-500' : 'bg-amber-500'}`} />
      {live ? 'Stream live' : status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
    </span>
  );
}

export function TopBar({
  user,
  status,
  unread,
  onLogout,
  onBell,
}: {
  user: UserDTO;
  status: SocketStatus;
  unread: number;
  onLogout: () => void;
  onBell?: () => void;
}) {
  const [muted, setMuted] = useMuted();
  const audioReady = useAudioUnlocked();
  // Browsers block sound until the user clicks or presses a key on the page.
  const needsClick = !muted && !audioReady;
  const toggleSound = () => {
    unlockAudio(); // this click counts as the gesture browsers require
    setMuted(!muted);
    if (muted) playChime({ preview: true }); // turning sound on: let them hear it
  };
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Logo />
          <StreamPill status={status} />
        </div>
        <div className="flex items-center gap-1.5 sm:gap-3">
          {user.role === 'admin' && (
            <Link to="/admin" className="rounded-lg px-2.5 py-1.5 text-sm font-bold text-brand hover:bg-brand-50">
              Admin
            </Link>
          )}
          <button
            onClick={toggleSound}
            className="relative rounded-lg p-2 text-ink-2 hover:bg-canvas hover:text-ink"
            aria-label={muted ? 'Unmute notification sound' : needsClick ? 'Enable notification sound' : 'Mute notification sound'}
            title={muted ? 'Sound off: click to turn on' : needsClick ? 'Click anywhere on the page to enable sound' : 'Sound on: click to mute'}
          >
            {needsClick && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" aria-hidden />}
            {muted ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m23 9-6 6M17 9l6 6" /></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></svg>
            )}
          </button>
          {onBell && (
            <button onClick={onBell} className="relative rounded-lg p-2 text-ink-2 hover:bg-canvas hover:text-ink lg:hidden" aria-label={`Notifications, ${unread} unread`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" /></svg>
              {unread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-brand px-1 text-[10px] font-black text-white">{unread > 99 ? '99+' : unread}</span>
              )}
            </button>
          )}
          <span className="hidden items-center gap-2 sm:flex">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-black text-white" aria-hidden>
              {user.username[0]?.toUpperCase()}
            </span>
            <span className="text-sm font-bold">{user.username}</span>
          </span>
          <button onClick={onLogout} className="rounded-lg border border-line px-3 py-1.5 text-sm font-bold text-ink-2 hover:bg-canvas hover:text-ink">
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}
