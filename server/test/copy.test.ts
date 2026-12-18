import { describe, expect, it } from 'vitest';
import { NOTIFIABLE_FIELDS, notificationCopy, type CopyChange } from '@ipl/shared';

const csk = { teamShort: 'CSK', teamName: 'Chennai Super Kings' };
const copy = (changes: CopyChange[], seed = 'evt-1') => notificationCopy({ ...csk, changes, seed });
const EMOJI_START = /^\p{Extended_Pictographic}/u;

describe('notification wording', () => {
  it('a captain change reads like news, naming the new (and old) captain', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const c = copy([{ field: 'captain', value: 'MS Dhoni', from: 'Ruturaj Gaikwad' }], `evt-${i}`);
      expect(c.headline).toMatch(EMOJI_START);
      expect(`${c.headline} ${c.message}`).toMatch(/CSK|Chennai/);
      expect(`${c.headline} ${c.message}`).toContain('MS Dhoni');
      seen.add(c.headline);
    }
    // Several versions rotate, so it doesn't read the same every time.
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('is stable: the same event always gets the same wording', () => {
    const changes: CopyChange[] = [{ field: 'titles', value: 6, from: 5 }];
    expect(copy(changes, 'same')).toEqual(copy(changes, 'same'));
  });

  it('tells one story for a win, not separate wins and points stories', () => {
    const c = copy([
      { field: 'wins', value: 9, from: 8 },
      { field: 'points', value: 18, from: 16 },
    ]);
    expect(c.headline).toMatch(/CSK/);
    expect(c.message).toMatch(/9 wins|[Ww]in number 9/);
    expect(c.message).toContain('18');
    expect(c.message).not.toMatch(/more (update|change)/); // points are part of the win story
  });

  it('leads with the most newsworthy change and counts the rest', () => {
    const c = copy([
      { field: 'captain', value: 'MS Dhoni', from: 'Ruturaj Gaikwad' },
      { field: 'homeGround', value: 'Chepauk', from: 'MA Chidambaram Stadium' },
      { field: 'points', value: 12, from: 8 },
    ]);
    expect(`${c.headline} ${c.message}`).toContain('MS Dhoni');
    expect(c.message).toMatch(/2 more (update|change)s/);
  });

  it('knows the difference between going up and coming down', () => {
    expect(copy([{ field: 'points', value: 14, from: 12 }]).headline).toMatch(/📈/);
    expect(copy([{ field: 'points', value: 10, from: 12 }]).headline).toMatch(/📉/);
    expect(copy([{ field: 'titles', value: 6, from: 5 }]).headline).toMatch(/🏆/);
    expect(copy([{ field: 'losses', value: 7, from: 6 }]).message).toContain('7');
  });

  it('every field, alone and without a previous value, produces a full message', () => {
    for (const field of NOTIFIABLE_FIELDS) {
      const value = field === 'captain' || field === 'headCoach' || field === 'homeGround' ? 'Someone' : 3;
      for (let i = 0; i < 12; i++) {
        const c = copy([{ field, value }], `${field}-${i}`);
        expect(c.headline).toMatch(EMOJI_START);
        expect(c.message.length).toBeGreaterThan(5);
        expect(`${c.headline} ${c.message}`).not.toMatch(/undefined|NaN|\{|\}/);
      }
    }
  });

  it('gets singular and plural right', () => {
    expect(copy([{ field: 'titles', value: 1, from: 2 }], 'a').message).not.toMatch(/1 IPL titles/);
    const many = Array.from({ length: 12 }, (_, i) => copy([{ field: 'losses', value: 1, from: 0 }], `l-${i}`).message);
    expect(many.join(' ')).not.toMatch(/\b1 losses\b|losss/);
  });
});
