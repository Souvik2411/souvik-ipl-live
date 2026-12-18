import { useEffect, useRef } from 'react';
import type { TeamDTO } from '@ipl/shared';
import { plural } from '../lib/format';

/**
 * Native <dialog>: focus trapping, Esc-to-close and the backdrop come from the browser.
 * The user decides what happens to this team's past notifications.
 */
export function UnfollowDialog({
  team,
  notificationCount,
  busy,
  onConfirm,
  onClose,
}: {
  team: TeamDTO | null;
  notificationCount: number;
  busy: boolean;
  onConfirm: (removeNotifications: boolean) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (team && !d.open) d.showModal();
    if (!team && d.open) d.close();
  }, [team]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()} // click on backdrop
      className="m-auto w-[min(480px,calc(100vw-2rem))] rounded-2xl p-0 shadow-2xl backdrop:bg-ink/40"
      aria-labelledby="unfollow-title"
    >
      {team && (
        <div className="p-6">
          <h2 id="unfollow-title" className="text-lg font-black">
            Unfollow {team.name}?
          </h2>
          <p className="mt-2 text-sm text-ink-2">
            You'll stop getting updates about {team.short}.{' '}
            {notificationCount > 0
              ? `You have ${plural(notificationCount, 'notification')} from this team. Keep them or delete them?`
              : 'You have no notifications from this team.'}
          </p>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-bold text-ink-2 hover:bg-canvas">
              Cancel
            </button>
            {notificationCount > 0 && (
              <button
                disabled={busy}
                onClick={() => onConfirm(true)}
                className="whitespace-nowrap rounded-lg border border-red-200 px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                Delete & unfollow
              </button>
            )}
            <button
              autoFocus
              disabled={busy}
              onClick={() => onConfirm(false)}
              className="whitespace-nowrap rounded-lg bg-brand px-4 py-2 text-sm font-bold text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {notificationCount > 0 ? 'Keep & unfollow' : 'Unfollow'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
