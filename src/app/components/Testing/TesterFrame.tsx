import type { ReactNode } from 'react';

/** Plain centred page of the tester's screens: invitation, signing in, list of runs. */
export function TesterFrame({ title, children }: { title: string; children: ReactNode }) {
     return (
          <div className="flex min-h-dvh items-start justify-center bg-bg-app px-4 py-10 md:items-center">
               <div className="flex w-full max-w-[460px] flex-col gap-5 rounded-lg bg-bg-surface p-6 md:p-8">
                    {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
                    <img src="/logo.svg" alt="Nokan" className="size-9" />
                    <h1 className="text-title text-balance text-fg">{title}</h1>
                    {children}
               </div>
          </div>
     );
}
