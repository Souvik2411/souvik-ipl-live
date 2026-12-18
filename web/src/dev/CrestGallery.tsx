import { TEAM_SHORTS } from '@ipl/shared';
import { TeamBadge } from '../components/TeamBadge';
import { TEAM_BRAND } from '../lib/teamBrand';

/** Dev-only design review page (/dev/crests): every crest at every size, on light and dark. */
export default function CrestGallery() {
  return (
    <div className="space-y-6 p-8">
      {(['bg-white', 'bg-panel'] as const).map((bg) => (
        <div key={bg} className={`${bg} grid grid-cols-5 gap-6 rounded-2xl p-6`}>
          {TEAM_SHORTS.map((s) => (
            <div key={s} className="flex flex-col items-center gap-2">
              <div className="flex items-end gap-3">
                <TeamBadge short={s} size="xl" />
                <TeamBadge short={s} size="lg" />
                <TeamBadge short={s} size="md" />
                <TeamBadge short={s} size="sm" />
              </div>
              <span className={`text-xs ${bg === 'bg-panel' ? 'text-white/70' : 'text-ink-2'}`}>{TEAM_BRAND[s].name}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
