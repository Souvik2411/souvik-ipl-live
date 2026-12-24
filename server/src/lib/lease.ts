import { LeaseModel } from '../models';

/**
 * Takes or renews the named lease. Returns true if `owner` holds it afterwards.
 * Atomic: the filter only matches a free (expired) lease or one we already hold; if another live
 * holder exists, the upsert collides on _id and we simply don't get it.
 */
export async function acquireLease(name: string, owner: string, ttlMs: number, now = new Date()): Promise<boolean> {
  try {
    const doc = await LeaseModel.findOneAndUpdate(
      { _id: name, $or: [{ owner }, { expiresAt: { $lte: now } }] },
      { $set: { owner, expiresAt: new Date(now.getTime() + ttlMs) } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return doc?.owner === owner;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false; // held by someone else
    throw err;
  }
}

export async function releaseLease(name: string, owner: string): Promise<void> {
  await LeaseModel.deleteOne({ _id: name, owner });
}
