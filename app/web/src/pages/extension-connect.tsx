import { useUser } from "@clerk/react";
import { ShieldCheck } from "lucide-react";
import { Brand } from "@/components/brand";

export function ExtensionConnectPage() {
  const { user } = useUser();
  const account = user?.username
    ? `@${user.username}`
    : (user?.primaryEmailAddress?.emailAddress ?? "your Marker account");

  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <section className="w-full max-w-[460px] animate-rise-in rounded-xl bg-surface p-8 text-center sm:p-12">
        <Brand className="justify-center" />
        <h1 className="mt-10 text-screen-title text-fg">You’re signed in</h1>
        <p className="mx-auto mt-3 max-w-sm text-body text-fg-secondary">
          Marker is signed in as{" "}
          <strong className="font-semibold text-fg">{account}</strong>. Reopen
          the extension popup so it can confirm the connection before syncing
          watched episodes.
        </p>
        <p className="mt-8 flex items-center justify-center gap-2 text-meta text-fg-muted">
          <ShieldCheck className="size-4 shrink-0" strokeWidth={1.9} />
          Managed by Clerk. No password is stored in the extension.
        </p>
      </section>
    </main>
  );
}
