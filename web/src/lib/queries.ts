import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import type {
  AdminTeamDTO,
  AdminTeamUpdate,
  FeedHealthDTO,
  LoginInput,
  MatchDTO,
  NotifiableField,
  NotificationDTO,
  NotificationPage,
  RegisterInput,
  StartMatchInput,
  SubscriptionDTO,
  TeamDTO,
  UserDTO,
} from '@ipl/shared';
import { api } from './api';

export const qk = {
  me: ['me'] as const,
  teams: ['teams'] as const,
  subscriptions: ['subscriptions'] as const,
  notifications: ['notifications'] as const,
  adminTeams: ['admin', 'teams'] as const,
  feed: ['admin', 'feed'] as const,
};

// ---------- Auth ----------

export function useMe() {
  return useQuery({
    queryKey: qk.me,
    // 200 with user: null when logged out (no 401 noise in the console).
    queryFn: async () => (await api<{ user: UserDTO | null }>('/api/auth/session')).user,
    staleTime: Infinity,
    retry: false,
  });
}

/**
 * Switch the session in the cache. Order matters: update `me` FIRST, so the router re-renders
 * (and unmounts the old screen) before the previous user's data is dropped. Clearing the whole
 * cache while observers are mounted would detach them and leave a stale screen behind.
 */
export function setSession(qc: QueryClient, user: UserDTO | null) {
  qc.setQueryData(qk.me, user);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== qk.me[0] });
}

function useSessionMutation<TInput>(path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => api<{ user: UserDTO }>(path, { method: 'POST', body: input }).then((r) => r.user),
    onSuccess: (user) => setSession(qc, user), // never show a previous user's cached data
  });
}

export const useLogin = () => useSessionMutation<LoginInput>('/api/auth/login');
export const useRegister = () => useSessionMutation<RegisterInput>('/api/auth/register');
export const useAdminLogin = () => useSessionMutation<LoginInput>('/api/auth/admin/login');

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/api/auth/logout', { method: 'POST' }),
    onSettled: () => setSession(qc, null),
  });
}

// ---------- Teams & subscriptions ----------

export const useTeams = () =>
  useQuery({ queryKey: qk.teams, queryFn: () => api<{ teams: TeamDTO[] }>('/api/teams').then((r) => r.teams) });

export const useSubscriptions = () =>
  useQuery({
    queryKey: qk.subscriptions,
    queryFn: () => api<{ subscriptions: SubscriptionDTO[] }>('/api/subscriptions').then((r) => r.subscriptions),
  });

/** Follow or change the field filter. Optimistic: the UI updates instantly and rolls back on error. */
export function useSetSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { team: TeamDTO; fields: NotifiableField[] }) =>
      api<{ subscription: SubscriptionDTO }>(`/api/subscriptions/${v.team.id}`, { method: 'PUT', body: { fields: v.fields } }),
    onMutate: async ({ team, fields }) => {
      await qc.cancelQueries({ queryKey: qk.subscriptions });
      const previous = qc.getQueryData<SubscriptionDTO[]>(qk.subscriptions);
      qc.setQueryData<SubscriptionDTO[]>(qk.subscriptions, (subs = []) => {
        const existing = subs.find((s) => s.teamId === team.id);
        if (existing) return subs.map((s) => (s.teamId === team.id ? { ...s, fields } : s));
        return [...subs, { teamId: team.id, teamShort: team.short, fields, createdAt: new Date().toISOString() }];
      });
      return { previous };
    },
    onError: (_err, _v, ctx) => qc.setQueryData(qk.subscriptions, ctx?.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.subscriptions }),
  });
}

export function useUnfollow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { teamId: string; removeNotifications: boolean }) =>
      api<{ removedNotifications: number }>(
        `/api/subscriptions/${v.teamId}?removeNotifications=${v.removeNotifications}`,
        { method: 'DELETE' },
      ),
    onSuccess: (_r, v) => {
      qc.setQueryData<SubscriptionDTO[]>(qk.subscriptions, (subs = []) => subs.filter((s) => s.teamId !== v.teamId));
      if (v.removeNotifications) void qc.invalidateQueries({ queryKey: qk.notifications });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.subscriptions }),
  });
}

// ---------- Notifications ----------

type NotifData = InfiniteData<NotificationPage, string | null>;

export const useNotifications = () =>
  useInfiniteQuery({
    queryKey: qk.notifications,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<NotificationPage>(`/api/notifications?limit=30${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (last) => last.nextCursor,
  });

/** Applies a change to every cached notification and keeps the counters consistent. */
function patchNotifications(data: NotifData | undefined, fn: (n: NotificationDTO) => NotificationDTO, unreadCount?: number) {
  if (!data) return data;
  const pages = data.pages.map((p) => ({ ...p, items: p.items.map(fn) }));
  if (unreadCount !== undefined) pages[0] = { ...pages[0]!, unreadCount };
  return { ...data, pages };
}

/** Called by the WebSocket layer: newest first, no refetch needed. */
export function prependNotification(qc: ReturnType<typeof useQueryClient>, n: NotificationDTO) {
  qc.setQueryData<NotifData>(qk.notifications, (data) => {
    if (!data || data.pages[0]?.items.some((x) => x.id === n.id)) return data;
    const [first, ...rest] = data.pages;
    const byTeam = { ...first!.byTeam };
    const c = byTeam[n.teamId] ?? { total: 0, unread: 0 };
    byTeam[n.teamId] = { total: c.total + 1, unread: c.unread + (n.read ? 0 : 1) };
    return {
      ...data,
      pages: [{ ...first!, items: [n, ...first!.items], unreadCount: first!.unreadCount + 1, byTeam }, ...rest],
    };
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ unreadCount: number }>(`/api/notifications/${id}/read`, { method: 'POST' }),
    onMutate: (id) => {
      qc.setQueryData<NotifData>(qk.notifications, (d) => {
        const target = d?.pages.flatMap((p) => p.items).find((n) => n.id === id);
        if (!d || !target || target.read) return d;
        const patched = patchNotifications(d, (n) => (n.id === id ? { ...n, read: true } : n), Math.max(0, d.pages[0]!.unreadCount - 1))!;
        const byTeam = { ...patched.pages[0]!.byTeam };
        const c = byTeam[target.teamId];
        if (c) byTeam[target.teamId] = { ...c, unread: Math.max(0, c.unread - 1) };
        patched.pages[0] = { ...patched.pages[0]!, byTeam };
        return patched;
      });
    },
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ updated: number }>('/api/notifications/read-all', { method: 'POST' }),
    onMutate: () => {
      qc.setQueryData<NotifData>(qk.notifications, (d) => {
        const patched = patchNotifications(d, (n) => ({ ...n, read: true }), 0);
        if (!patched) return patched;
        const byTeam = Object.fromEntries(
          Object.entries(patched.pages[0]!.byTeam ?? {}).map(([k, v]) => [k, { ...v, unread: 0 }]),
        );
        patched.pages[0] = { ...patched.pages[0]!, byTeam };
        return patched;
      });
    },
    onError: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  });
}

// ---------- Admin ----------

export const useAdminTeams = () =>
  useQuery({
    queryKey: qk.adminTeams,
    queryFn: () => api<{ teams: AdminTeamDTO[] }>('/api/admin/teams').then((r) => r.teams),
    refetchInterval: 15_000, // follower counts change as users follow/unfollow
  });

export function useAdminUpdateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; update: AdminTeamUpdate }) =>
      api<{ team: TeamDTO; changed: string[] }>(`/api/admin/teams/${v.id}`, { method: 'PATCH', body: v.update }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.adminTeams }),
  });
}

export function useMatchAction() {
  return useMutation({
    mutationFn: (
      a:
        | { type: 'start'; body: StartMatchInput }
        | { type: 'pause' }
        | { type: 'resume' }
        | { type: 'settings'; body: { speed?: 'normal' | 'fast'; autoRestart?: boolean } },
    ) =>
      a.type === 'settings'
        ? api<{ match: MatchDTO }>('/api/admin/match/settings', { method: 'PATCH', body: a.body })
        : api<{ match: MatchDTO }>(`/api/admin/match/${a.type}`, { method: 'POST', body: 'body' in a ? a.body : undefined }),
  });
}

/** Live score feed health (admin console). Refreshed often: it changes with every poll. */
export function useFeedHealth() {
  return useQuery({
    queryKey: qk.feed,
    queryFn: () => api<{ feed: FeedHealthDTO }>('/api/admin/feed').then((r) => r.feed),
    refetchInterval: 10_000,
  });
}
