import { useState } from 'react';
import { FIELD_LABELS, type NotificationDTO } from '@ipl/shared';
import { timeAgo, useNow } from '../lib/format';
import { useMarkAllRead, useMarkRead, useNotifications } from '../lib/queries';
import { TeamBadge } from './TeamBadge';

function NotificationItem({ n, now, onRead }: { n: NotificationDTO; now: number; onRead: () => void }) {
  const details = n.changes.map((c) => `${FIELD_LABELS[c.field]} ${c.value}`).join(', ');
  return (
    <li>
      <button
        onClick={onRead}
        className={`animate-slide-in flex w-full gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-canvas ${
          n.read ? '' : 'bg-brand-50/60'
        }`}
        aria-label={`${n.headline} ${n.message} ${details}${n.read ? '' : ' (unread)'}`}
      >
        <TeamBadge short={n.teamShort} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm leading-snug font-black">{n.headline}</p>
            {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden />}
          </div>
          <p className="mt-0.5 text-sm leading-snug text-ink-2">{n.message}</p>
          {/* Every changed field and its new value (the grouped record of the update). */}
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 rounded-lg bg-canvas/80 px-2.5 py-1.5 text-xs">
            {n.changes.map((c) => (
              <div key={c.field} className="contents">
                <dt className="text-ink-2">{FIELD_LABELS[c.field]}</dt>
                <dd className="min-w-0 break-words">
                  {c.from !== undefined && (
                    <>
                      <span className="text-ink-3">{c.from}</span>
                      <span className="px-1 text-ink-3" aria-label="changed to">
                        →
                      </span>
                    </>
                  )}
                  <span className="font-black">{c.value}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-1.5 text-xs text-ink-3">
            {n.teamName} · <time dateTime={n.createdAt}>{timeAgo(n.createdAt, now)}</time>
          </p>
        </div>
      </button>
    </li>
  );
}

export function NotificationsPanel({ tab, onTabChange }: { tab: 'all' | 'unread'; onTabChange: (t: 'all' | 'unread') => void }) {
  const now = useNow();
  const q = useNotifications();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  const all = q.data?.pages.flatMap((p) => p.items) ?? [];
  const unreadCount = q.data?.pages[0]?.unreadCount ?? 0;
  const items = tab === 'unread' ? all.filter((n) => !n.read) : all;

  return (
    <section className="flex h-full flex-col rounded-2xl border border-line bg-white shadow-sm" aria-labelledby="notif-heading">
      <header className="flex items-center justify-between px-4 pt-4">
        <h2 id="notif-heading" className="font-black">
          Notifications
        </h2>
        <button
          onClick={() => markAll.mutate()}
          disabled={unreadCount === 0}
          className="text-sm font-bold text-brand hover:underline disabled:cursor-default disabled:text-ink-3 disabled:no-underline"
        >
          Mark all read
        </button>
      </header>

      <div className="mx-4 mt-3 grid grid-cols-2 rounded-lg bg-canvas p-1 text-sm" role="tablist">
        {(['all', 'unread'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => onTabChange(t)}
            className={`flex items-center justify-center gap-2 rounded-md py-1.5 font-bold ${tab === t ? 'bg-white text-ink shadow-sm' : 'text-ink-2'}`}
          >
            {t === 'all' ? 'All' : 'Unread'}
            <span className={`rounded-full px-1.5 text-xs ${t === 'unread' && unreadCount > 0 ? 'bg-brand text-white' : 'bg-line text-ink-2'}`}>
              {t === 'all' ? (q.data?.pages[0]?.byTeam ? Object.values(q.data.pages[0].byTeam).reduce((s, c) => s + c.total, 0) : all.length) : unreadCount}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-1 pb-2">
        {q.isPending ? (
          <ul className="space-y-2 p-3" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-16 animate-pulse rounded-xl bg-canvas" />
            ))}
          </ul>
        ) : q.isError ? (
          <p className="p-4 text-sm text-red-700">
            Couldn't load notifications.{' '}
            <button className="font-bold underline" onClick={() => q.refetch()}>
              Retry
            </button>
          </p>
        ) : items.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-2xl" aria-hidden>🔔</p>
            <p className="mt-2 font-bold">{tab === 'unread' ? 'All caught up' : 'No notifications yet'}</p>
            <p className="mt-1 text-sm text-ink-3">
              {tab === 'unread' ? 'New updates from your teams will appear here.' : 'Follow a team and changes will show up here instantly.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-1 px-2">
            {items.map((n) => (
              <NotificationItem key={n.id} n={n} now={now} onRead={() => !n.read && markRead.mutate(n.id)} />
            ))}
          </ul>
        )}
        {q.hasNextPage && (
          <div className="p-3 text-center">
            <button
              onClick={() => q.fetchNextPage()}
              disabled={q.isFetchingNextPage}
              className="rounded-lg border border-line px-4 py-1.5 text-sm font-bold text-ink-2 hover:bg-canvas"
            >
              {q.isFetchingNextPage ? 'Loading…' : 'Load older'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
