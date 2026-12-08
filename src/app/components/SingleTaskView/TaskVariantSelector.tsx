'use client';

import { useTranslation } from 'react-i18next';
import { FlameIcon, LayersIcon, SquareCheckIcon } from 'lucide-react';
import { TaskType } from '@/app/types/globalTypes';

interface TaskVariantSelectorProps {
     /** Currently selected task type. */
     selectedType: TaskType;
     /** Called with the type the user picks. */
     onChange: (type: TaskType) => void;
     /** Larger icons and an intro line, used on the first step of the new-task flow. */
     large?: boolean;
}

/**
 * Radio group for the task type (task, story, bug) of a new task.
 *
 * @param props - {@link TaskVariantSelectorProps}.
 * @returns Stacked rows on narrow screens, three cards from the `sm` breakpoint.
 */
const TaskVariantSelector = ({ selectedType, onChange, large }: TaskVariantSelectorProps) => {
     const { t } = useTranslation();

     const VARIANTS: { value: TaskType; label: string; description: string; icon: React.ReactNode }[] = [
          {
               value: 'task',
               label: t('taskVariant.newTask'),
               description: t('taskVariant.newTaskDesc'),
               icon: <SquareCheckIcon className={large ? 'w-5 h-5' : 'w-4 h-4'} />,
          },
          {
               value: 'story',
               label: t('taskVariant.story'),
               description: t('taskVariant.storyDesc'),
               icon: <LayersIcon className={large ? 'w-5 h-5' : 'w-4 h-4'} />,
          },
          {
               value: 'bug',
               label: t('taskVariant.bug'),
               description: t('taskVariant.bugDesc'),
               icon: <FlameIcon className={large ? 'w-5 h-5' : 'w-4 h-4'} />,
          },
     ];

     /*
      * Below `sm` the variants stack as full-width rows (radio, icon and label; the description under
      * them only on the first step, the form itself keeps 44px rows), so the labels never wrap into a 100px column on a 375px screen. From `sm` up
      * they sit side by side as three cards.
      */
     const renderCards = () => (
          <div role="radiogroup" aria-label={t('taskVariant.taskType')} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
               {VARIANTS.map((variant) => {
                    const isActive = selectedType === variant.value;
                    return (
                         <button
                              key={variant.value}
                              type="button"
                              role="radio"
                              aria-checked={isActive}
                              onClick={() => onChange(variant.value)}
                              className={`min-h-11 rounded-lg px-3 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-accent ${
                                   isActive
                                        ? 'bg-bg-raised ring-1 ring-accent/40'
                                        : 'bg-bg-raised/50 hover:bg-bg-hover'
                              }`}
                         >
                              <span className={`flex items-center gap-2 ${large ? 'mb-1' : 'sm:mb-1'}`}>
                                   <span className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 transition ${
                                        isActive ? 'border-accent' : 'border-border-control'
                                   }`}>
                                        {isActive && <span className="size-2 rounded-full bg-accent" />}
                                   </span>
                                   <span className={`shrink-0 ${isActive ? 'text-fg' : 'text-fg-subtle'}`}>
                                        {variant.icon}
                                   </span>
                                   <span className={`text-sm ${isActive ? 'text-fg' : 'text-fg-muted'}`}>{variant.label}</span>
                              </span>
                              <span className={`pl-6 text-caption leading-tight text-fg-subtle ${large ? 'block' : 'hidden sm:block'}`}>{variant.description}</span>
                         </button>
                    );
               })}
          </div>
     );

     if (large) {
          return (
               <div>
                    <p className="text-xs text-fg-muted mb-1">Co chcesz utworzyć?</p>
                    <p className="text-caption text-fg-subtle mb-3">Wybierz typ zadania, które chcesz dodać</p>
                    {renderCards()}
               </div>
          );
     }

     return (
          <div>
               <p className="text-xs text-fg-muted mb-2">{t('taskVariant.taskType')}</p>
               {renderCards()}
          </div>
     );
};

export default TaskVariantSelector;
