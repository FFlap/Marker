import { useNavigate, useSearch } from "@tanstack/react-router";
import { Brand } from "@/components/brand";
import { ProfileForm } from "@/components/profile-form";
import { safeInternalPath } from "@/lib/utils";

export function ProfileSetupPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { next?: string };
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[520px] content-center px-5 py-16 sm:px-8">
      <div className="animate-rise-in">
        <Brand />
        <h1 className="mt-8 text-screen-title text-fg sm:text-detail-title">
          Create your profile
        </h1>
        <p className="mt-2 text-body text-fg-secondary">
          Choose how you’ll appear to people you follow.
        </p>
        <div className="mt-10">
          <ProfileForm
            setup
            onSaved={() => void navigate({ to: safeInternalPath(search.next) })}
          />
        </div>
      </div>
    </main>
  );
}
