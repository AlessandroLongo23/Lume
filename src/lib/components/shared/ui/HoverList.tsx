'use client';

import type { ReactElement, ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';
import { ListBox } from './list/ListBox';

interface HoverListProps {
  /** The button that opens the list, usually an icon-only `Button` with `tooltip={false}`. */
  trigger: ReactElement;
  /** What the list holds, shown above the rows. */
  title: string;
  /** `ListRow`s. */
  children: ReactNode;
}

/**
 * A titled list that opens while the pointer rests on its trigger. A tap,
 * Enter or Space opens it too, so its rows are reachable without a mouse.
 */
export function HoverList({ trigger, title, children }: HoverListProps) {
  return (
    <Popover.Root>
      <Popover.Trigger openOnHover delay={100} closeDelay={150} render={trigger} />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={4} collisionPadding={8} className="z-popover">
          <Popover.Popup
            className={[
              'surface-float w-60 overflow-hidden outline-none',
              'transition-[opacity,translate] duration-[var(--duration-fast)] ease-[var(--ease-out)]',
              'data-[starting-style]:opacity-0 data-[starting-style]:-translate-y-1 data-[ending-style]:opacity-0 data-[ending-style]:-translate-y-1',
              'motion-reduce:translate-y-0!',
            ].join(' ')}
          >
            <Popover.Title className="px-4 pt-3 pb-1 text-xs font-normal text-[var(--lume-text-secondary)]">
              {title}
            </Popover.Title>
            <ListBox className="max-h-64 overflow-y-auto overscroll-contain">{children}</ListBox>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
