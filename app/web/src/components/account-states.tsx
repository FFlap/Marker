import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

export function AccountLinkError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="grid min-h-dvh place-items-center px-6 text-center"
    >
      <div className="grid animate-rise-in justify-items-center gap-2">
        <Brand compact />
        <p className="mt-5 text-row-title text-fg">
          We couldn’t link this account to Marker
        </p>
        <p className="text-body text-fg-muted">
          Check your connection, then try again.
        </p>
        <Button className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  );
}

export function AccountLoading() {
  return (
    <div className="grid min-h-dvh place-items-center" aria-busy="true">
      <span className="grid animate-fade-in justify-items-center gap-4">
        <Brand compact className="animate-pulse" />
        <span className="sr-only">Opening Marker…</span>
      </span>
    </div>
  );
}

/** A whole-screen message (page not found, a page that failed) with a way home. */
export function StatusScreen({
  title,
  detail,
}: {
  title: string;
  detail?: string;
}) {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="grid animate-rise-in justify-items-center gap-2">
        <Brand compact />
        <h1 className="mt-5 text-screen-title text-fg">{title}</h1>
        {detail ? <p className="text-body text-fg-muted">{detail}</p> : null}
        <Button asChild className="mt-5">
          <a href="/">Back to Marker</a>
        </Button>
      </div>
    </main>
  );
}
