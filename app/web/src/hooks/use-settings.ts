import { useRef, useState } from "react";
import { Effect } from "effect";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { saveProfile } from "@marker/shared/clientEffects";
import { useToast } from "@/components/ui/toast";
import { useOperation } from "@/hooks/use-operation";
import { usePendingTasks } from "@/hooks/use-pending-tasks";

type Stored = FunctionReturnType<typeof api.settings.getSettings>;
type Patch = FunctionArgs<typeof api.settings.setSettings>;
export type SettingKey = Exclude<keyof Patch, "today">;

export const DEFAULT_SETTINGS = {
  defaultView: "list",
  gridColumns: 3,
  listTextSize: "medium",
  listColumns: 1,
  listSpacing: "standard",
  posterLabels: "beside",
  activityRatings: true,
  activityWatching: true,
  activityWatched: true,
  confirmWatchedMove: true,
  airingInWatching: true,
  rateOnWatch: true,
} as const satisfies Omit<Stored, "userId" | "_id" | "_creationTime">;

type Current = {
  -readonly [Key in keyof typeof DEFAULT_SETTINGS]: NonNullable<Stored[Key]>;
};

/**
 * Your settings with each change showing at once. A change holds until its save settles, and
 * a slower, older save never clears a newer value for the same setting.
 */
export function useSettings() {
  const runOperation = useOperation();
  const toast = useToast();
  const stored = useQuery(api.settings.getSettings, {});
  const setSettings = useMutation(api.settings.setSettings);
  const [pending, setPending] = usePendingTasks();
  const [optimistic, setOptimistic] = useState<Partial<Current>>({});
  const versions = useRef<Partial<Record<SettingKey, number>>>({});
  const current = { ...DEFAULT_SETTINGS, ...stored, ...optimistic } as Current;

  const update = async <K extends SettingKey>(
    key: K,
    value: NonNullable<Patch[K]>,
    context?: Pick<Patch, "today">,
  ) => {
    const version = (versions.current[key] ?? 0) + 1;
    versions.current[key] = version;
    setPending((existing) => new Set(existing).add(key));
    setOptimistic((existing) => ({ ...existing, [key]: value }));
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveProfile(() => setSettings({ [key]: value, ...context }));
      }),
      {
        // A newer change to the same setting has replaced this one; only its result counts.
        failure: () => {
          if (versions.current[key] === version)
            toast.show("Couldn’t update settings");
        },
        settled: () => {
          if (versions.current[key] !== version) return;
          setOptimistic((existing) => {
            const next = { ...existing };
            delete next[key];
            return next;
          });
          setPending((existing) => {
            const next = new Set(existing);
            next.delete(key);
            return next;
          });
        },
      },
    );
  };

  return { current, loaded: stored !== undefined, pending, update };
}
