import * as React from "react";
import { vi } from "vitest";

/**
 * A stand-in for `@tanstack/react-router` in page tests: links are plain anchors with their
 * params filled in, and navigation is a spy. Tests set `params` and `search` per case.
 */
export const router = {
  navigate: vi.fn<(options: unknown) => Promise<void>>(),
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  /** The current history entry's state. */
  state: {} as { parent?: string },
};

type LinkProps = Omit<React.ComponentProps<"a">, "children"> & {
  to?: string;
  params?: Record<string, string>;
  search?: unknown;
  activeProps?: unknown;
  activeOptions?: unknown;
  preload?: unknown;
  replace?: boolean;
  state?: { parent?: string };
  children?: React.ReactNode | ((state: { isActive: boolean }) => React.ReactNode);
};

export const Link = React.forwardRef<HTMLAnchorElement, LinkProps>(
  (
    {
      to = "",
      params,
      search: _search,
      activeProps: _activeProps,
      activeOptions: _activeOptions,
      preload: _preload,
      replace,
      state,
      children,
      ...props
    },
    ref,
  ) => {
    const href = Object.entries(params ?? {}).reduce(
      (path, [key, value]) => path.replace(`$${key}`, encodeURIComponent(value)),
      to,
    );
    return (
      // How the link would navigate, for tests to check: replacing the entry, and its history state.
      <a
        ref={ref}
        href={href}
        data-replace={replace ? "" : undefined}
        data-parent={state?.parent}
        {...props}
      >
        {typeof children === "function" ? children({ isActive: false }) : children}
      </a>
    );
  },
);
Link.displayName = "Link";

export const useNavigate = () => router.navigate;
export const useRouter = () => ({
  history: { canGoBack: () => false, back: vi.fn<() => void>() },
  navigate: router.navigate,
});
export const useParams = () => router.params;
export const useSearch = () => router.search;
export const useBlocker = () => ({ status: "idle", proceed: vi.fn<() => void>(), reset: vi.fn<() => void>() });
export const useRouterState = ({ select }: { select?: (state: unknown) => unknown } = {}) => {
  const state = { location: { pathname: "/", search: {}, state: router.state } };
  return select ? select(state) : state;
};
export const Navigate = () => null;
export const Outlet = () => null;
