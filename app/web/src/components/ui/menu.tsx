import * as React from "react";
import * as MenuPrimitive from "@radix-ui/react-dropdown-menu";
import * as ContextMenuPrimitive from "@radix-ui/react-context-menu";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, EllipsisVertical } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Floating surfaces (menus, popovers) share one look and one in/out motion: the dialogs'
 * panel, with fields one step above it.
 */
const floatingClass =
  "raised-surface z-50 overflow-hidden rounded-lg border border-line-strong/70 bg-surface shadow-lg focus:outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in";

export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;

export const MenuContent = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Content>
>(({ className, sideOffset = 6, align = "end", ...props }, ref) => (
  <MenuPrimitive.Portal>
    <MenuPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      align={align}
      collisionPadding={12}
      className={cn(
        floatingClass,
        "min-w-[220px] p-1.5 origin-[var(--radix-dropdown-menu-content-transform-origin)]",
        className,
      )}
      {...props}
    />
  </MenuPrimitive.Portal>
));
MenuContent.displayName = "MenuContent";

const itemClass =
  "relative flex min-h-control-sm cursor-pointer select-none items-center gap-3 rounded-md px-3 py-2 text-label font-medium text-fg outline-none transition-colors duration-fast data-[disabled]:pointer-events-none data-[highlighted]:bg-line data-[disabled]:text-fg-faint [&_svg]:size-[17px] [&_svg]:shrink-0 [&_svg]:text-fg-secondary";

export const MenuItem = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Item> & {
    tone?: "default" | "danger";
  }
>(({ className, tone = "default", ...props }, ref) => (
  <MenuPrimitive.Item
    ref={ref}
    className={cn(
      itemClass,
      tone === "danger" && "text-danger [&_svg]:text-danger",
      className,
    )}
    {...props}
  />
));
MenuItem.displayName = "MenuItem";

/** A choice in a set; the current one is ticked. */
export const MenuCheckItem = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.CheckboxItem>
>(({ className, children, ...props }, ref) => (
  <MenuPrimitive.CheckboxItem
    ref={ref}
    className={cn(itemClass, "pr-9", className)}
    {...props}
  >
    {children}
    <MenuPrimitive.ItemIndicator className="absolute right-3">
      <Check className="!text-fg" strokeWidth={2.2} />
    </MenuPrimitive.ItemIndicator>
  </MenuPrimitive.CheckboxItem>
));
MenuCheckItem.displayName = "MenuCheckItem";

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <MenuPrimitive.Label className="px-3 pb-1 pt-2 text-caption font-semibold text-fg-muted">
      {children}
    </MenuPrimitive.Label>
  );
}

export function MenuSeparator() {
  return <MenuPrimitive.Separator className="mx-1.5 my-1.5 h-px bg-line" />;
}

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, sideOffset = 8, align = "end", ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      align={align}
      // Phones keep the same 16px side margins as dialogs, so the panel sits centred.
      collisionPadding={16}
      className={cn(
        floatingClass,
        "w-[min(360px,calc(100vw-32px))] origin-[var(--radix-popover-content-transform-origin)] max-md:shadow-dim",
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = "PopoverContent";

/** One action in an item's menu. Groups of them are separated by a line. */
export type MenuAction = {
  key: string;
  label: string;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  onSelect: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
};

/**
 * An item's actions behind the vertical three-dot button. The same actions open with a
 * right-click or a long press on the item when it is wrapped in `ContextActions`.
 */
export function ActionMenu({
  label,
  groups,
  className,
  size = "sm",
  onOpenChange,
}: {
  /** Names the button: "Actions for Frieren". */
  label: string;
  groups: readonly (readonly MenuAction[])[];
  className?: string;
  size?: "sm" | "md";
  onOpenChange?: (open: boolean) => void;
}) {
  const visible = groups.filter((group) => group.length);
  if (!visible.length) return null;
  return (
    <Menu modal={false} onOpenChange={onOpenChange}>
      <MenuTrigger asChild>
        <IconButton
          aria-label={label}
          size={size}
          tone="muted"
          className={className}
          data-no-drag=""
        >
          <EllipsisVertical strokeWidth={2} />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        {visible.map((group, index) => (
          <React.Fragment key={group[0]?.key ?? index}>
            {index > 0 && <MenuSeparator />}
            {group.map((action) => (
              <MenuItem
                key={action.key}
                tone={action.tone}
                disabled={action.disabled}
                onSelect={action.onSelect}
              >
                {action.icon && <action.icon strokeWidth={1.9} />}
                {action.label}
              </MenuItem>
            ))}
          </React.Fragment>
        ))}
      </MenuContent>
    </Menu>
  );
}

/** Right-click (or long press on touch) opens the item's actions where the pointer is. */
export function ContextActions({
  groups,
  children,
  disabled = false,
}: {
  groups: readonly (readonly MenuAction[])[];
  children: React.ReactElement;
  disabled?: boolean;
}) {
  const visible = groups.filter((group) => group.length);
  if (!visible.length || disabled) return children;
  return (
    <ContextMenuPrimitive.Root modal={false}>
      <ContextMenuPrimitive.Trigger asChild>
        {children}
      </ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content
          collisionPadding={12}
          className={cn(
            floatingClass,
            "min-w-[220px] p-1.5 origin-[var(--radix-context-menu-content-transform-origin)]",
          )}
        >
          {visible.map((group, index) => (
            <React.Fragment key={group[0]?.key ?? index}>
              {index > 0 && (
                <ContextMenuPrimitive.Separator className="mx-1.5 my-1.5 h-px bg-line" />
              )}
              {group.map((action) => (
                <ContextMenuPrimitive.Item
                  key={action.key}
                  disabled={action.disabled}
                  onSelect={action.onSelect}
                  className={cn(
                    itemClass,
                    action.tone === "danger" &&
                      "text-danger [&_svg]:text-danger",
                  )}
                >
                  {action.icon && <action.icon strokeWidth={1.9} />}
                  {action.label}
                </ContextMenuPrimitive.Item>
              ))}
            </React.Fragment>
          ))}
        </ContextMenuPrimitive.Content>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  );
}
