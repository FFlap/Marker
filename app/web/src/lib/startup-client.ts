import type { ConvexReactClient } from "convex/react";

/** A query with no answer yet, which is how every query reads until the account is ready. */
const pendingWatch = {
  // Dropped when the real client takes over, the page is told to read again, so answers that
  // client already holds show at once rather than only when they next change.
  onUpdate: (update: () => void) => () => queueMicrotask(update),
  localQueryResult: () => undefined,
  localQueryLogs: () => undefined,
  journal: () => undefined,
};

/**
 * Stands in for the Convex client while the account is still being checked, so pages can show
 * their own loading states instead of a blank screen. Nothing reaches the server: every query
 * reads as loading, and anything sent is dropped and never settles. Providing the real client
 * afterwards subscribes each query for real without remounting the page, and page effects send
 * again, since the functions `useMutation` and `useAction` return change with the client.
 */
export function startupClient(client: ConvexReactClient) {
  return new Proxy(client, {
    get(target, key) {
      if (key === "watchQuery" || key === "watchPaginatedQuery")
        return () => pendingWatch;
      if (key === "prewarmQuery") return () => {};
      if (key === "query" || key === "mutation" || key === "action")
        return () => new Promise<never>(() => {});
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
