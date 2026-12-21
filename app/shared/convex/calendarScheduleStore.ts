import { scheduleWriteState } from './lifecycles';
import { v, type Infer } from 'convex/values';
import {
  internalMutation,
  internalQuery,
  type ActionCtx,
  type QueryCtx,
} from './_generated/server';
import { internal } from './_generated/api';
import {
  releaseValidator,
  libraryTitleValidator,
  eventValidator,
  scheduleKey,
} from './calendarTypes';

const RELEASE_PAGE_SIZE = 500;
const CHUNK_SIZE = 250;
const writeArgs = {
  key: v.string(),
  month: v.string(),
  token: v.string(),
  refreshedAt: v.number(),
  publishedAt: v.optional(v.number()),
};

export const begin = internalMutation({
  args: writeArgs,
  returns: v.boolean(),
  handler: async (ctx, { key, month, token, refreshedAt, publishedAt }) => {
    const incomingPublishedAt = publishedAt ?? refreshedAt;
    const row = await ctx.db
      .query('calendarSchedules')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    const currentPublishedAt = row?.publishedAt ?? row?.refreshedAt ?? 0;
    const stagingPublishedAt = row?.stagingPublishedAt ?? row?.stagingRefreshedAt ?? 0;
    if (
      row &&
      (row.refreshedAt > refreshedAt ||
        currentPublishedAt > incomingPublishedAt ||
        ((row.stagingExpiresAt ?? 0) > Date.now() &&
          ((row.stagingRefreshedAt ?? 0) > refreshedAt ||
            stagingPublishedAt > incomingPublishedAt)))
    )
      return false;
    if (row?.stagingVersion && row.stagingVersion !== token)
      await ctx.scheduler.runAfter(0, internal.calendarScheduleStore.discardVersion, {
        key,
        version: row.stagingVersion,
      });
    const staging = {
      stagingVersion: token,
      stagingNextChunk: 0,
      stagingRefreshedAt: refreshedAt,
      stagingPublishedAt: incomingPublishedAt,
      stagingExpiresAt: Date.now() + 120_000,
    };
    if (row) await ctx.db.patch(row._id, staging);
    else
      await ctx.db.insert('calendarSchedules', {
        key,
        month,
        eventCount: 0,
        refreshedAt: 0,
        ...staging,
      });
    return true;
  },
});
export const writeChunk = internalMutation({
  args: { ...writeArgs, chunk: v.number(), events: v.array(releaseValidator), done: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, { key, month, token, refreshedAt, publishedAt, chunk, events, done }) => {
    if (events.length > CHUNK_SIZE || (!done && events.length !== CHUNK_SIZE))
      throw new Error('Invalid release chunk');
    const row = await ctx.db
      .query('calendarSchedules')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    const write = scheduleWriteState(row);
    if (
      !row ||
      write.state !== 'writing' ||
      write.token !== token ||
      write.nextChunk !== chunk ||
      write.refreshedAt !== refreshedAt
    )
      return false;
    await ctx.db.insert('calendarReleaseChunks', { key, month, version: token, chunk, events });
    await ctx.db.patch(
      row._id,
      done
        ? {
            version: token,
            eventCount: chunk * CHUNK_SIZE + events.length,
            refreshedAt,
            publishedAt: row.stagingPublishedAt ?? publishedAt ?? refreshedAt,
            stagingVersion: undefined,
            stagingNextChunk: undefined,
            stagingRefreshedAt: undefined,
            stagingPublishedAt: undefined,
            stagingExpiresAt: undefined,
          }
        : { stagingNextChunk: chunk + 1, stagingExpiresAt: Date.now() + 120_000 },
    );
    if (done && row.version)
      await ctx.scheduler.runAfter(0, internal.calendarScheduleStore.discardVersion, {
        key,
        version: row.version,
      });
    return true;
  },
});
export const saveBatch = internalMutation({
  args: {
    schedules: v.array(
      v.object({
        key: v.string(),
        month: v.string(),
        token: v.string(),
        refreshedAt: v.number(),
        publishedAt: v.optional(v.number()),
        events: v.array(releaseValidator),
      }),
    ),
  },
  returns: v.array(v.boolean()),
  handler: async (ctx, { schedules }) => {
    if (schedules.length > 40) throw new Error('Schedule batch exceeds storage limit');
    let totalEvents = 0;
    const seenKeys = new Set<string>();
    for (const schedule of schedules) {
      if (seenKeys.has(schedule.key)) throw new Error('Duplicate schedule key in batch');
      seenKeys.add(schedule.key);
      if (schedule.events.length > CHUNK_SIZE) throw new Error('Invalid release chunk');
      totalEvents += schedule.events.length;
    }
    if (totalEvents > RELEASE_PAGE_SIZE) throw new Error('Schedule batch exceeds event limit');
    const now = Date.now();
    const rows = await Promise.all(
      schedules.map((schedule) =>
        ctx.db
          .query('calendarSchedules')
          .withIndex('by_key', (q) => q.eq('key', schedule.key))
          .unique(),
      ),
    );
    const results: boolean[] = [];
    const writes: Promise<unknown>[] = [];
    for (let index = 0; index < schedules.length; index += 1) {
      const { key, month, token, refreshedAt, publishedAt, events } = schedules[index]!;
      const incomingPublishedAt = publishedAt ?? refreshedAt;
      const row = rows[index];
      const currentPublishedAt = row?.publishedAt ?? row?.refreshedAt ?? 0;
      const stagingPublishedAt = row?.stagingPublishedAt ?? row?.stagingRefreshedAt ?? 0;
      if (
        row &&
        (row.refreshedAt > refreshedAt ||
          currentPublishedAt > incomingPublishedAt ||
          ((row.stagingExpiresAt ?? 0) > now &&
            ((row.stagingRefreshedAt ?? 0) > refreshedAt ||
              stagingPublishedAt > incomingPublishedAt)))
      ) {
        results.push(false);
        continue;
      }
      if (events.length > 0) {
        writes.push(
          ctx.db.insert('calendarReleaseChunks', { key, month, version: token, chunk: 0, events }),
        );
      }
      const published = {
        version: token,
        eventCount: events.length,
        refreshedAt,
        publishedAt: incomingPublishedAt,
        stagingVersion: undefined,
        stagingNextChunk: undefined,
        stagingRefreshedAt: undefined,
        stagingPublishedAt: undefined,
        stagingExpiresAt: undefined,
      };
      writes.push(
        row
          ? ctx.db.patch(row._id, published)
          : ctx.db.insert('calendarSchedules', { key, month, ...published }),
      );
      if (row?.stagingVersion && row.stagingVersion !== token) {
        writes.push(
          ctx.scheduler.runAfter(0, internal.calendarScheduleStore.discardVersion, {
            key,
            version: row.stagingVersion,
          }),
        );
      }
      if (row?.version && row.eventCount > 0) {
        writes.push(
          ctx.scheduler.runAfter(0, internal.calendarScheduleStore.discardVersion, {
            key,
            version: row.version,
          }),
        );
      }
      results.push(true);
    }
    await Promise.all(writes);
    return results;
  },
});

export const discardVersion = internalMutation({
  args: { key: v.string(), version: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query('calendarReleaseChunks')
      .withIndex('by_key_version_chunk', (q) => q.eq('key', args.key).eq('version', args.version))
      .take(100);
    for (const row of rows) await ctx.db.delete(row._id);
    if (rows.length === 100)
      await ctx.scheduler.runAfter(0, internal.calendarScheduleStore.discardVersion, args);
    return null;
  },
});

async function read(ctx: QueryCtx, key: string, offset: number, limit: number) {
  const row = await ctx.db
    .query('calendarSchedules')
    .withIndex('by_key', (q) => q.eq('key', key))
    .unique();
  if (!row?.version) return { events: [], count: 0, version: '' };
  const count = row.eventCount;
  const version = row.version;
  if (limit <= 0 || offset >= count) return { events: [], count, version };
  const chunks = await ctx.db
    .query('calendarReleaseChunks')
    .withIndex('by_key_version_chunk', (q) =>
      q
        .eq('key', key)
        .eq('version', version)
        .gte('chunk', Math.floor(offset / CHUNK_SIZE)),
    )
    .take(Math.ceil(limit / CHUNK_SIZE) + 1);
  return {
    events: chunks
      .flatMap((chunk) => chunk.events)
      .slice(offset % CHUNK_SIZE, (offset % CHUNK_SIZE) + limit),
    count,
    version,
  };
}
export const readPage = internalQuery({
  args: { key: v.string(), offset: v.number() },
  returns: v.object({ events: v.array(releaseValidator), count: v.number(), version: v.string() }),
  handler: (ctx, { key, offset }) => read(ctx, key, offset, RELEASE_PAGE_SIZE),
});
export const releases = internalQuery({
  args: {
    month: v.string(),
    region: v.string(),
    items: v.array(libraryTitleValidator),
    offset: v.number(),
    version: v.optional(v.string()),
  },
  returns: v.object({
    events: v.array(eventValidator),
    nextOffset: v.union(v.number(), v.null()),
    version: v.string(),
    refreshedAts: v.array(v.number()),
  }),
  handler: async (ctx, { month, region, items, offset, version }) => {
    if (!Number.isInteger(offset) || offset < 0 || items.length > 100)
      throw new Error('Invalid release cursor');
    const keys = items.map((item) => scheduleKey(month, region, item));
    const rows = await Promise.all(
      keys.map((key) =>
        ctx.db
          .query('calendarSchedules')
          .withIndex('by_key', (q) => q.eq('key', key))
          .unique(),
      ),
    );
    const generations: string[] = [];
    const slices: {
      index: number;
      key: string;
      version: string;
      skip: number;
      limit: number;
    }[] = [];
    let skip = offset;
    let remaining = RELEASE_PAGE_SIZE;
    let hasMore = false;
    for (let index = 0; index < items.length; index += 1) {
      const key = keys[index]!;
      const row = rows[index];
      const rowVersion = row?.version ?? '';
      const count = row?.version ? row.eventCount : 0;
      generations.push(JSON.stringify([key, rowVersion]));
      if (skip >= count) {
        skip -= count;
        continue;
      }
      if (remaining > 0) {
        const take = Math.min(remaining, count - skip);
        if (take > 0) {
          slices.push({ index, key, version: rowVersion, skip, limit: take });
          remaining -= take;
        }
        if (skip + take < count) hasMore = true;
      } else if (count > 0) {
        hasMore = true;
      }
      skip = 0;
    }
    const currentVersion = JSON.stringify(generations);
    if (version !== undefined && version !== currentVersion)
      throw new Error('Release dates changed. Please retry the calendar.');
    const chunkResults = await Promise.all(
      slices.map(async (slice) => {
        const chunks = await ctx.db
          .query('calendarReleaseChunks')
          .withIndex('by_key_version_chunk', (q) =>
            q
              .eq('key', slice.key)
              .eq('version', slice.version)
              .gte('chunk', Math.floor(slice.skip / CHUNK_SIZE)),
          )
          .take(Math.ceil(slice.limit / CHUNK_SIZE) + 1);
        const item = items[slice.index]!;
        return chunks
          .flatMap((chunk) => chunk.events)
          .slice(slice.skip % CHUNK_SIZE, (slice.skip % CHUNK_SIZE) + slice.limit)
          .map((event) => ({ ...item, ...event }));
      }),
    );
    const events = chunkResults.flat();
    return {
      events,
      nextOffset: hasMore ? offset + events.length : null,
      version: currentVersion,
      refreshedAts: rows.map((row) => (row?.version ? row.refreshedAt : 0)),
    };
  },
});

export async function readAll(ctx: ActionCtx, key: string) {
  const events: Infer<typeof releaseValidator>[] = [];
  let offset = 0;
  let version: string | undefined;
  while (true) {
    const page = await ctx.runQuery(internal.calendarScheduleStore.readPage, { key, offset });
    if (version !== undefined && version !== page.version)
      throw new Error('Release dates changed. Please retry the calendar.');
    version = page.version;
    events.push(...page.events);
    offset += page.events.length;
    if (offset >= page.count || !page.events.length) return events;
  }
}
export async function save(
  ctx: ActionCtx,
  key: string,
  month: string,
  refreshedAt: number,
  events: Infer<typeof releaseValidator>[],
  publishedAt?: number,
) {
  const args = {
    key,
    month,
    refreshedAt,
    ...(publishedAt !== undefined && { publishedAt }),
    token: crypto.randomUUID(),
  };
  if (!(await ctx.runMutation(internal.calendarScheduleStore.begin, args))) return false;
  for (let offset = 0; offset < Math.max(1, events.length); offset += CHUNK_SIZE)
    if (
      !(await ctx.runMutation(internal.calendarScheduleStore.writeChunk, {
        ...args,
        chunk: offset / CHUNK_SIZE,
        events: events.slice(offset, offset + CHUNK_SIZE),
        done: offset + CHUNK_SIZE >= events.length,
      }))
    )
      return false;
  return true;
}

export async function saveMany(
  ctx: ActionCtx,
  schedules: {
    key: string;
    month: string;
    refreshedAt: number;
    publishedAt?: number;
    events: Infer<typeof releaseValidator>[];
  }[],
): Promise<boolean> {
  if (!schedules.length) return true;
  const small: typeof schedules = [];
  const large: typeof schedules = [];
  for (const schedule of schedules) {
    if (schedule.events.length <= CHUNK_SIZE) small.push(schedule);
    else large.push(schedule);
  }
  const batches: (typeof schedules)[] = [];
  let current: typeof schedules = [];
  let currentEvents = 0;
  for (const schedule of small) {
    if (
      current.length >= 40 ||
      (current.length > 0 && currentEvents + schedule.events.length > RELEASE_PAGE_SIZE)
    ) {
      batches.push(current);
      current = [];
      currentEvents = 0;
    }
    current.push(schedule);
    currentEvents += schedule.events.length;
  }
  if (current.length) batches.push(current);
  let allSaved = true;
  for (let offset = 0; offset < batches.length; offset += 4) {
    const outcomes = await Promise.all(
      batches.slice(offset, offset + 4).map((batch) =>
        ctx.runMutation(internal.calendarScheduleStore.saveBatch, {
          schedules: batch.map((item) => ({ ...item, token: crypto.randomUUID() })),
        }),
      ),
    );
    if (outcomes.some((batchOutcome) => batchOutcome.some((ok) => !ok))) allSaved = false;
  }
  for (let offset = 0; offset < large.length; offset += 4) {
    const outcomes = await Promise.all(
      large
        .slice(offset, offset + 4)
        .map((item) =>
          save(ctx, item.key, item.month, item.refreshedAt, item.events, item.publishedAt),
        ),
    );
    if (outcomes.some((ok) => !ok)) allSaved = false;
  }
  return allSaved;
}
