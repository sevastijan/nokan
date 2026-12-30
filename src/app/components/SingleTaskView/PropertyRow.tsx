import type { ReactNode } from 'react';

/** Ghost trigger shared by all property values: aligned with the text, hover background only. */
export const PROP_TRIGGER =
     '-mx-2 inline-flex h-7 max-w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-body whitespace-nowrap text-fg transition-colors [&_svg]:shrink-0 hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-accent';

/**
 * One property row: label (dt) and value (dd).
 *
 * @param props.label - Property name.
 * @param props.children - Property value or picker.
 */
export const PropRow = ({ label, children }: { label: string; children: ReactNode }) => (
     <>
          <dt className="flex h-8 items-center text-small whitespace-nowrap text-fg-muted">{label}</dt>
          <dd className="flex min-h-8 min-w-0 items-center">{children}</dd>
     </>
);
