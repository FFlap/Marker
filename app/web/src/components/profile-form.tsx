import { useState, type FormEvent } from "react";
import { Camera, Globe2, LockKeyhole, Trash2 } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { saveProfile } from "@marker/shared/clientEffects";
import { Button } from "@/components/ui/button";
import { Avatar, Skeleton } from "@/components/ui/content";
import { Radio, RadioOption } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { useAvatarUpload } from "@/hooks/use-avatar-upload";
import { useOperation } from "@/hooks/use-operation";
import { useTaskState } from "@/hooks/use-task-state";
import { cn, USERNAME_PATTERN } from "@/lib/utils";

const VISIBILITY = [
  {
    value: true,
    title: "Public",
    detail: "Anyone can view your profile and watch statistics.",
    Icon: Globe2,
  },
  {
    value: false,
    title: "Private",
    detail:
      "Only you and approved followers can see your activity. Public tags stay visible to everyone.",
    Icon: LockKeyhole,
  },
] as const;

const USERNAME_HINT = "3–24 characters. Letters, numbers and underscores.";

/** Photo, username and (after setup) visibility: shared by profile setup and Edit profile. */
export function ProfileForm({
  setup = false,
  onSaved,
}: {
  setup?: boolean;
  onSaved: () => void;
}) {
  const profile = useQuery(api.profiles.me, {});
  const save = useMutation(api.profiles.save);
  const run = useOperation();
  const [usernameDraft, setUsername] = useState<string>();
  const [isPublicDraft, setIsPublic] = useState<boolean>();
  const {
    pending: saving,
    error,
    setPending: setSaving,
    setError,
  } = useTaskState();
  // Photo problems show by the photo, so they never mark a valid username as wrong.
  const [photoError, setPhotoError] = useState("");
  const {
    pending: photoPending,
    upload,
    clear: clearAvatar,
  } = useAvatarUpload(setPhotoError);
  const username = usernameDraft ?? (setup ? "" : (profile?.username ?? ""));
  const isPublic = isPublicDraft ?? profile?.isPublic ?? false;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = username.trim();
    if (!USERNAME_PATTERN.test(value)) {
      setError("Use 3–24 letters, numbers or underscores.");
      return;
    }
    setSaving(true);
    setError("");
    await run.write(
      saveProfile(() => save({ username: value, isPublic })),
      {
        success: onSaved,
        failure: ({ cause }) => {
          const message = cause instanceof Error ? cause.message : "";
          setError(
            /taken/i.test(message)
              ? "That username is already taken."
              : "Couldn’t save your profile. Please try again.",
          );
        },
        settled: () => setSaving(false),
      },
    );
  };

  if (profile === undefined)
    return (
      <div aria-hidden="true" className="grid gap-8">
        <div className="flex items-center gap-5">
          <Skeleton className="size-[88px] rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-28 rounded-full" />
            <Skeleton className="h-3 w-48 rounded-full" />
          </div>
        </div>
        <Skeleton className="h-control-lg rounded-md" />
      </div>
    );

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-8">
      <div className="flex items-center gap-5">
        <label className="group relative shrink-0 cursor-pointer rounded-full">
          <span className="sr-only">
            {profile?.avatarUrl ? "Change profile photo" : "Add profile photo"}
          </span>
          <Avatar
            username={username || profile?.username}
            url={profile?.avatarUrl}
            size={88}
            className="transition-[filter] duration-base group-hover:brightness-90"
          />
          <span className="absolute bottom-0 right-0 grid size-8 place-items-center rounded-full border-3 border-bg bg-fg text-bg">
            <Camera className="size-3.5" strokeWidth={2.2} />
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="sr-only"
            disabled={photoPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void upload(file);
            }}
          />
        </label>
        <div className="grid gap-1">
          <span className="text-row-title text-fg">
            {profile?.avatarUrl ? "Your photo" : "Add a photo"}
          </span>
          <span
            role={photoError ? "alert" : undefined}
            className={cn(
              "text-meta",
              photoError && !photoPending ? "text-danger" : "text-fg-muted",
            )}
          >
            {photoPending
              ? "Uploading…"
              : photoError || "Square images work best. Up to 5 MB."}
          </span>
          {profile?.avatarUrl && (
            <Button
              variant="ghost"
              size="sm"
              className="-ml-3.5 mt-1 justify-self-start text-fg-secondary"
              disabled={photoPending}
              onClick={() => void clearAvatar()}
            >
              <Trash2 strokeWidth={1.9} /> Remove
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-2">
        <label htmlFor="profile-username" className="text-label text-fg">
          Username
        </label>
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-body text-fg-muted"
          >
            @
          </span>
          <Input
            id="profile-username"
            value={username}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="username"
            maxLength={24}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby="profile-username-hint"
            onChange={(event) => {
              setUsername(event.target.value.replace(/\s/g, ""));
              setError("");
            }}
            className="pl-9"
          />
        </div>
        <p
          id="profile-username-hint"
          role={error ? "alert" : undefined}
          className={cn("text-meta", error ? "text-danger" : "text-fg-muted")}
        >
          {error || USERNAME_HINT}
        </p>
      </div>

      {!setup && (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-label text-fg">
            Profile visibility
          </legend>
          {/* Plain rows with the radio on the right, like every other single choice in settings. */}
          <div className="-mx-4 grid">
            {VISIBILITY.map(({ value, title, detail, Icon }) => {
              const selected = isPublic === value;
              return (
                <RadioOption
                  key={title}
                  name="profile-visibility"
                  checked={selected}
                  disabled={saving}
                  onSelect={() => setIsPublic(value)}
                  className="flex min-h-16 items-center gap-4 rounded-md px-4 py-3 text-left transition-colors duration-fast hover:bg-surface"
                >
                  <Icon className="size-5 shrink-0 text-fg" strokeWidth={1.8} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="text-row-title text-fg">{title}</span>
                    <span className="text-meta text-fg-muted">{detail}</span>
                  </span>
                  <Radio selected={selected} />
                </RadioOption>
              );
            })}
          </div>
        </fieldset>
      )}

      <Button
        type="submit"
        size="lg"
        className="sm:min-w-[200px] sm:justify-self-start"
        disabled={saving || photoPending || !username.trim()}
      >
        {saving ? "Saving…" : setup ? "Create profile" : "Save changes"}
      </Button>
    </form>
  );
}
