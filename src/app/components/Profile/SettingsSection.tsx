import type { ReactNode } from 'react';

/** Props of {@link SettingsSection}. */
export interface SettingsSectionProps {
     title: string;
     description?: string;
     children: ReactNode;
}

/** A titled group of settings. */
export function SettingsSection({ title, description, children }: SettingsSectionProps) {
     return (
          <section className="flex flex-col gap-3">
               <div>
                    <h2 className="text-heading text-fg">{title}</h2>
                    {description && <p className="text-fg-muted">{description}</p>}
               </div>
               {children}
          </section>
     );
}
