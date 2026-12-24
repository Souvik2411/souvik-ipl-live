import { useEffect, useMemo, useState } from 'react';
import type { NotifiableField, TeamDTO, UserDTO } from '@ipl/shared';
import { SeasonRecordChart, TitlesChart } from '../components/Charts';
import { DiscoverTeams } from '../components/DiscoverTeams';
import { LiveScorecard } from '../components/LiveScorecard';
import { NotificationsPanel } from '../components/NotificationsPanel';
import { TeamCard } from '../components/TeamCard';
import { useToast } from '../components/Toasts';
import { TopBar } from '../components/TopBar';
import { UnfollowDialog } from '../components/UnfollowDialog';
import { greeting, plural } from '../lib/format';
import { useLogout, useNotifications, useSetSubscription, useSubscriptions, useTeams, useUnfollow } from '../lib/queries';
import { RealtimeProvider, useRealtime } from '../realtime/RealtimeProvider';
import { useLiveScore } from '../realtime/useLiveScore';

export function Dashboard({ user }: { user: UserDTO }) {
  return (
    <RealtimeProvider>
      <DashboardInner user={user} />
    </RealtimeProvider>
  );
}

function SectionHeading({ id, title, aside }: { id: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between">
      <h2 id={id} className="text-lg font-black">
        {title}
      </h2>
      {aside && <span className="text-sm text-ink-3">{aside}</span>}
    </div>
  );
}

function DashboardInner({ user }: { user: UserDTO }) {
  const toast = useToast();
  const { status, missedWhileAway, dismissAway } = useRealtime();
  const score = useLiveScore();
  const teamsQ = useTeams();
  const subsQ = useSubscriptions();
  const notifQ = useNotifications();
  const setSub = useSetSubscription();
  const unfollow = useUnfollow();
  const logout = useLogout();

  const [panelOpen, setPanelOpen] = useState(false); // mobile drawer
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [unfollowing, setUnfollowing] = useState<TeamDTO | null>(null);

  const teams = teamsQ.data ?? [];
  const subs = subsQ.data ?? [];
  const byTeam = notifQ.data?.pages[0]?.byTeam ?? {};
  const unread = notifQ.data?.pages[0]?.unreadCount ?? 0;

  const followedIds = useMemo(() => new Set(subs.map((s) => s.teamId)), [subs]);
  const followedTeams = teams.filter((t) => followedIds.has(t.id));
  const otherTeams = teams.filter((t) => !followedIds.has(t.id));

  // Close the mobile drawer with Escape.
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPanelOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panelOpen]);

  const changeFields = (team: TeamDTO, fields: NotifiableField[]) =>
    setSub.mutate(
      { team, fields },
      { onError: () => toast({ tone: 'error', title: "Couldn't save your preference", body: 'Please try again.' }) },
    );

  const follow = (team: TeamDTO) =>
    setSub.mutate(
      { team, fields: [] },
      {
        onSuccess: () => toast({ tone: 'success', team: team.short, title: `Following ${team.name}`, body: "You'll be notified of every change." }),
        onError: () => toast({ tone: 'error', title: `Couldn't follow ${team.short}`, body: 'Please try again.' }),
      },
    );

  const confirmUnfollow = (removeNotifications: boolean) => {
    if (!unfollowing) return;
    const team = unfollowing;
    unfollow.mutate(
      { teamId: team.id, removeNotifications },
      {
        onSuccess: (r) => {
          setUnfollowing(null);
          toast({
            team: team.short,
            title: `Unfollowed ${team.short}`,
            body: removeNotifications ? `${plural(r.removedNotifications, 'notification')} deleted.` : 'Past notifications kept.',
          });
        },
        onError: () => toast({ tone: 'error', title: `Couldn't unfollow ${team.short}`, body: 'Please try again.' }),
      },
    );
  };

  const panel = <NotificationsPanel tab={tab} onTabChange={setTab} />;

  return (
    <div className="min-h-dvh bg-white">
      <TopBar user={user} status={status} unread={unread} onLogout={() => logout.mutate()} onBell={() => setPanelOpen(true)} />

      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <main className="min-w-0 space-y-8">
          <div>
            <h1 className="text-2xl font-black sm:text-3xl">
              {greeting()}, {user.username}
            </h1>
            <p className="mt-1 text-sm text-ink-3">
              Following {plural(followedTeams.length, 'team')} · {unread > 0 ? `${unread} unread` : 'all caught up'}
            </p>
          </div>

          {missedWhileAway > 0 && (
            <div role="status" className="animate-slide-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-brand-50 px-4 py-3">
              <p className="text-sm">
                <strong>{plural(missedWhileAway, 'update')}</strong> while you were away.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setTab('unread');
                    setPanelOpen(true);
                    dismissAway();
                  }}
                  className="rounded-lg bg-brand px-3 py-1.5 text-sm font-bold text-white hover:bg-brand-600"
                >
                  Show me
                </button>
                <button onClick={dismissAway} className="rounded-lg px-3 py-1.5 text-sm font-bold text-ink-2 hover:bg-white" aria-label="Dismiss">
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <LiveScorecard board={score.board} status={score.status} snapshotSeqs={score.snapshotSeqs} />

          <section aria-labelledby="my-teams">
            <SectionHeading id="my-teams" title="My teams" aside={`${followedTeams.length} of ${teams.length || 10} subscribed`} />
            {teamsQ.isPending || subsQ.isPending ? (
              <div className="grid gap-4 md:grid-cols-2">
                {[0, 1].map((i) => (
                  <div key={i} className="h-80 animate-pulse rounded-2xl bg-canvas" />
                ))}
              </div>
            ) : teamsQ.isError || subsQ.isError ? (
              <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                Couldn't load your teams.{' '}
                <button className="font-bold underline" onClick={() => void Promise.all([teamsQ.refetch(), subsQ.refetch()])}>
                  Retry
                </button>
              </p>
            ) : followedTeams.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-8 text-center">
                <p className="font-black">You're not following any team yet</p>
                <p className="mt-1 text-sm text-ink-3">Pick one under “Discover teams” below and you'll hear about every change, live.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {followedTeams.map((t) => (
                  <TeamCard
                    key={t.id}
                    team={t}
                    subscription={subs.find((s) => s.teamId === t.id)!}
                    counts={byTeam[t.id]}
                    onFieldsChange={(fields) => changeFields(t, fields)}
                    onUnfollow={() => setUnfollowing(t)}
                  />
                ))}
              </div>
            )}
          </section>

          {teams.length > 0 && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <TitlesChart teams={teams} followed={followedIds} />
              <SeasonRecordChart teams={followedTeams} />
            </div>
          )}

          <section aria-labelledby="discover">
            <SectionHeading id="discover" title="Discover teams" />
            <DiscoverTeams teams={otherTeams} onFollow={follow} pendingId={setSub.isPending ? setSub.variables?.team.id : undefined} />
          </section>
        </main>

        {/* Desktop: sticky side panel. Mobile: slide-over drawer opened from the bell. */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 h-[calc(100dvh-6.5rem)]">{panel}</div>
        </aside>
      </div>

      {panelOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Notifications">
          <button className="absolute inset-0 bg-ink/40" onClick={() => setPanelOpen(false)} aria-label="Close notifications" />
          <div className="animate-slide-in absolute inset-y-0 right-0 flex w-[min(400px,100vw)] flex-col bg-white p-3">
            <button onClick={() => setPanelOpen(false)} className="mb-2 self-end rounded-lg px-3 py-1 text-sm font-bold text-ink-2 hover:bg-canvas">
              Close ✕
            </button>
            <div className="min-h-0 flex-1">{panel}</div>
          </div>
        </div>
      )}

      <UnfollowDialog
        team={unfollowing}
        notificationCount={unfollowing ? (byTeam[unfollowing.id]?.total ?? 0) : 0}
        busy={unfollow.isPending}
        onConfirm={confirmUnfollow}
        onClose={() => setUnfollowing(null)}
      />
    </div>
  );
}
