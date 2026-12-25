import { act, cleanup, render, screen } from "@testing-library/react";
import { ConvexProvider, useQuery, type ConvexReactClient } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import { startupClient } from "@/lib/startup-client";

const profile = makeFunctionReference<"query">("profiles:me");
const real = {
  logger: { warn: vi.fn<() => void>() },
  watchQuery: vi.fn<() => object>(() => ({
    onUpdate: () => () => {},
    localQueryResult: () => "viewer",
  })),
  mutation: vi.fn<() => Promise<unknown>>(),
};
const realClient = real as unknown as ConvexReactClient;
const client = startupClient(realClient);

afterEach(cleanup);

function Profile() {
  return <p>{useQuery(profile, {}) ?? "loading"}</p>;
}

it("reads every query as loading without asking the real client", () => {
  render(
    <ConvexProvider client={client}>
      <Profile />
    </ConvexProvider>,
  );
  expect(screen.getByText("loading")).toBeInTheDocument();
  expect(real.watchQuery).not.toHaveBeenCalled();
  expect(client.logger).toBe(real.logger);
});

it("shows answers the real client already holds once it takes over", async () => {
  const { rerender } = render(
    <ConvexProvider client={client}>
      <Profile />
    </ConvexProvider>,
  );
  const shown = screen.getByText("loading");
  await act(async () => {
    rerender(
      <ConvexProvider client={realClient}>
        <Profile />
      </ConvexProvider>,
    );
    await Promise.resolve();
  });
  expect(screen.getByText("viewer")).toBe(shown);
});

it("drops what a page sends before the account is ready", async () => {
  const settled = vi.fn<() => void>();
  void client
    .mutation(makeFunctionReference<"mutation">("settings:set"), {})
    .then(settled, settled);
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(settled).not.toHaveBeenCalled();
  expect(real.mutation).not.toHaveBeenCalled();
});
