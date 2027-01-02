'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { splitStep } from '@/lib/test-steps';

/** Value to type; a tap copies it, so nobody has to retype it. */
function CopyValue({ value }: { value: string }) {
     const [copied, setCopied] = useState(false);
     const copy = async () => {
          try {
               await navigator.clipboard.writeText(value);
               setCopied(true);
               setTimeout(() => setCopied(false), 1500);
          } catch {
               // No clipboard access: the text can still be read and typed
          }
     };
     const Icon = copied ? Check : Copy;
     return (
          <button
               type="button"
               onClick={copy}
               aria-label={copied ? `Skopiowano: ${value}` : `Kopiuj: ${value}`}
               className="mx-0.5 inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border border-border bg-bg-hover px-2 py-0.5 text-left align-baseline font-medium break-words text-fg transition-colors hover:bg-bg-active focus-visible:outline-2"
          >
               <span className="min-w-0 break-words">{value}</span>
               <Icon aria-hidden className="size-3.5 shrink-0 text-fg-muted" />
          </button>
     );
}

/**
 * Text of a step: names from the screen in bold, values to type as tiles that copy.
 *
 * @param props.text - Text with ** and ` markers.
 */
export function StepText({ text }: { text: string }) {
     return (
          <>
               {splitStep(text).map((part, i) => {
                    if (part.kind === 'name') return <strong key={i} className="font-semibold text-fg">{part.text}</strong>;
                    if (part.kind === 'value') return <CopyValue key={i} value={part.text} />;
                    return <span key={i}>{part.text}</span>;
               })}
          </>
     );
}
