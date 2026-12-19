import { useMemo, useState } from "react";
import { Effect } from "effect";
import { useMutation, useQuery } from "convex/react";
import {
  useBlocker,
  useNavigate,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { Check } from "lucide-react";
import { api } from "@marker/shared/api";
import type { Id } from "@marker/shared/dataModel";
import { saveLibrary } from "@marker/shared/clientEffects";
import { compareTitles } from "@marker/shared/titles";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { EmptyState, PosterImage, Skeleton } from "@/components/ui/content";
import { CheckOption } from "@/components/ui/controls";
import { SearchField } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useOperation } from "@/hooks/use-operation";
import { normalizeTag } from "@/lib/library-filters";
import { libraryStatusLabels } from "@/lib/library-status";
import { cn } from "@/lib/utils";
import type { WebLibraryItem } from "@/types";

const BATCH_SIZE = 100;
/** The server's per-title tag limit. */
const MAX_TAGS = 20;
const plural = (count: number) =>
  `${count} ${count === 1 ? "title" : "titles"}`;

/** Pick which library titles carry a tag: tick to add, untick to remove, then save. */
export function TagAddPage() {
  const runOperation = useOperation();
  const toast = useToast();
  const navigate = useNavigate();
  const router = useRouter();
  const { tag } = useParams({ from: "/app/tags/$tag/add" });
  const items = useQuery(api.library.items.listItems, {});
  const addTagToItems = useMutation(api.library.items.addTagToItems);
  const removeTagFromItems = useMutation(api.library.items.removeTagFromItems);
  const [search, setSearch] = useState("");
  // The membership wanted for each title touched. Adds and removes come from it against the
  // live library, so a title can't be in both.
  const [desired, setDesired] = useState<Map<string, boolean>>(new Map());
  const [saving, setSaving] = useState(false);
  // The server's locale-independent match, so this agrees with what a save changes.
  const tagKey = normalizeTag(tag);
  const isMember = (item: WebLibraryItem) =>
    item.tags.some((entry) => normalizeTag(entry) === tagKey);
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (items ?? [])
      .filter(
        (item) => !query || item.title.toLocaleLowerCase().includes(query),
      )
      .toSorted((left, right) => compareTitles(left.title, right.title));
  }, [items, search]);
  const isChecked = (item: WebLibraryItem) =>
    desired.get(String(item._id)) ?? isMember(item);
  const added = new Set<string>();
  const removed = new Set<string>();
  for (const item of items ?? []) {
    const want = desired.get(String(item._id));
    if (want === undefined || want === isMember(item)) continue;
    (want ? added : removed).add(String(item._id));
  }
  const changes = added.size + removed.size;
  const memberCount = (items ?? []).filter(isMember).length;
  const blocker = useBlocker({
    shouldBlockFn: () => changes > 0 && !saving,
    // Reloading asks only while there are changes to lose.
    enableBeforeUnload: () => changes > 0 && !saving,
    withResolver: true,
  });

  const summary = [
    added.size ? `add ${plural(added.size)}` : undefined,
    removed.size ? `remove ${plural(removed.size)}` : undefined,
  ]
    .filter(Boolean)
    .join(", ");

  const leave = () => {
    if (router.history.canGoBack()) router.history.back();
    else void navigate({ to: "/tags/$tag", params: { tag } });
  };

  const confirm = async () => {
    if (!changes || saving) return;
    setSaving(true);
    const addIds = [...added] as Id<"items">[];
    const removeIds = [...removed] as Id<"items">[];
    const full: string[] = [];
    // Counted from what the server changed, which another tab may have done already.
    let addedCount = 0;
    let removedCount = 0;
    const skippedNote = () => {
      if (!full.length) return undefined;
      const names =
        full.length > 2
          ? `${full.slice(0, 2).join(", ")} and ${full.length - 2} more`
          : full.join(" and ");
      return `${names} already ${full.length === 1 ? "has" : "have"} ${MAX_TAGS} tags`;
    };
    const landed = (ids: Id<"items">[]) =>
      setDesired((current) => {
        const next = new Map(current);
        for (const id of ids) next.delete(String(id));
        return next;
      });
    await runOperation.write(
      Effect.gen(function* () {
        for (let start = 0; start < addIds.length; start += BATCH_SIZE) {
          const batch = addIds.slice(start, start + BATCH_SIZE);
          const result = yield* saveLibrary(() =>
            addTagToItems({ tag, itemIds: batch }),
          );
          full.push(...result.full);
          addedCount += result.updated;
          landed(batch);
        }
        for (let start = 0; start < removeIds.length; start += BATCH_SIZE) {
          const batch = removeIds.slice(start, start + BATCH_SIZE);
          const result = yield* saveLibrary(() =>
            removeTagFromItems({ tag, itemIds: batch }),
          );
          removedCount += result.updated;
          landed(batch);
        }
      }),
      {
        success: () => {
          const saved = [
            addedCount ? `Added ${plural(addedCount)} to ${tag}` : undefined,
            removedCount
              ? `removed ${plural(removedCount)}${addedCount ? "" : ` from ${tag}`}`
              : undefined,
          ]
            .filter(Boolean)
            .join(", ");
          toast.show(
            [
              saved
                ? saved[0]!.toUpperCase() + saved.slice(1)
                : full.length
                  ? undefined
                  : `${tag} was already up to date`,
              skippedNote(),
            ]
              .filter(Boolean)
              .map((sentence) => `${sentence}.`)
              .join(" "),
          );
          setSaving(false);
          leave();
        },
        failure: () => {
          // Titles skipped at the limit are already cleared, so say so now.
          toast.show(
            [`Some changes to ${tag} didn’t save. Try again`, skippedNote()]
              .filter(Boolean)
              .map((sentence) => `${sentence}.`)
              .join(" "),
          );
          setSaving(false);
        },
      },
    );
  };

  return (
    <>
      <PageHeader title={`${tag} titles`} back="always" backFallback="/tags" />
      <Page className={cn("pt-1", changes > 0 && "pb-40")}>
        <div className="grid gap-2.5">
          <SearchField
            aria-label="Search your library"
            placeholder="Search your library"
            value={search}
            onValueChange={setSearch}
          />
          {items !== undefined && (
            <p className="px-1 text-meta text-fg-muted">
              {memberCount + added.size - removed.size} of{" "}
              {plural(items.length)} in {tag}
            </p>
          )}
        </div>
        <div className="mt-4">
          {items === undefined ? (
            <div aria-hidden="true" className="grid">
              {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="flex items-center gap-4 py-2.5">
                  <Skeleton className="aspect-[2/3] w-11 rounded-xs" />
                  <span className="grid flex-1 gap-2">
                    <Skeleton className="h-4 w-1/2 rounded-full" />
                    <Skeleton className="h-3 w-24 rounded-full" />
                  </span>
                </div>
              ))}
            </div>
          ) : !filtered.length ? (
            <EmptyState
              title={
                items.length ? "No matching titles" : "Your library is empty"
              }
              detail={
                items.length
                  ? "Try another search."
                  : "Add titles to your library first."
              }
            />
          ) : (
            <div className="-mx-3 grid">
              {filtered.map((item) => {
                const checked = isChecked(item);
                // A title at the tag limit can't take this tag until one is removed.
                const full =
                  !checked && !isMember(item) && item.tags.length >= MAX_TAGS;
                return (
                  <CheckOption
                    key={item._id}
                    checked={checked}
                    disabled={saving}
                    onToggle={() =>
                      full
                        ? toast.show(
                            `${item.title} already has ${MAX_TAGS} tags`,
                          )
                        : setDesired((current) => {
                            const next = new Map(current);
                            // Back to how it is saved: nothing left to change.
                            if (!checked === isMember(item))
                              next.delete(String(item._id));
                            else next.set(String(item._id), !checked);
                            return next;
                          })
                    }
                    className="flex min-h-[76px] w-full items-center gap-4 rounded-md px-3 py-2.5 text-left transition-colors duration-fast hover:bg-surface"
                  >
                    <PosterImage
                      path={item.posterPath}
                      title={item.title}
                      rounded="xs"
                      className="w-11 shrink-0"
                    />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="line-clamp-2 text-row-title text-fg">
                        {item.title}
                      </span>
                      <span className="text-meta text-fg-muted">
                        {full
                          ? `${MAX_TAGS} tags · Remove a tag first`
                          : `${item.isAnime ? (item.mediaType === "movie" ? "Anime movie" : "Anime") : item.mediaType === "movie" ? "Movie" : "TV show"} · ${libraryStatusLabels[item.status]}`}
                      </span>
                    </span>
                    {!full && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "grid size-[26px] shrink-0 place-items-center rounded-full border-1.5 transition-colors duration-base ease-out",
                          checked
                            ? "border-fg bg-fg text-bg"
                            : "border-control",
                        )}
                      >
                        <Check
                          className={cn(
                            "size-3.5 transition-transform duration-base ease-out",
                            checked ? "scale-100" : "scale-0",
                          )}
                          strokeWidth={3}
                        />
                      </span>
                    )}
                  </CheckOption>
                );
              })}
            </div>
          )}
        </div>
      </Page>
      {changes > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 animate-rise-in border-t border-line bg-bg/[.92] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:left-rail lg:left-[var(--sidebar-width)]">
          <div className="mx-auto max-w-content px-5 sm:px-8 lg:px-12">
            <div className="flex items-center gap-4 py-4">
              <p className="min-w-0 flex-1 text-label text-fg-secondary">
                {summary[0]!.toUpperCase() + summary.slice(1)}
              </p>
              <Button
                size="lg"
                disabled={saving}
                onClick={() => void confirm()}
              >
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={blocker.status === "blocked"}
        title="Discard changes?"
        message={`Your changes to ${tag} haven’t been saved.`}
        confirmLabel="Discard"
        destructive
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
