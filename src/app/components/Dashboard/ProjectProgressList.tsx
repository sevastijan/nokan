'use client';

import Link from 'next/link';
import { ProjectAvatar } from '@/components/layout';
import type { ProjectProgress } from '@/lib/dashboard';
import { DashboardCard } from './DashboardCard';

export interface ProjectProgressItem {
     id: string;
     title: string;
     avatarUrl?: string | null;
}

export interface ProjectProgressListProps {
     projects: ProjectProgressItem[];
     progress: Map<string, ProjectProgress>;
     /** Total number of projects, shown on the "all projects" link. */
     totalCount: number;
     onShowAll: () => void;
}

/**
 * Projects with a done/total progress bar.
 *
 * @param props - {@link ProjectProgressListProps}.
 * @returns The projects card.
 */
export function ProjectProgressList({ projects, progress, totalCount, onShowAll }: ProjectProgressListProps) {
     return (
          <DashboardCard
               title="Projekty"
               count={totalCount}
               action={
                    <button type="button" onClick={onShowAll} className="text-small text-fg-muted hover:text-fg">
                         Zarządzaj
                    </button>
               }
          >
               <ul className="flex flex-col py-1">
                    {projects.map((project) => {
                         const p = progress.get(project.id) ?? { total: 0, done: 0 };
                         const share = p.total > 0 ? p.done / p.total : 0;
                         return (
                              <li key={project.id}>
                                   <Link href={`/board/${project.id}`} className="flex flex-col gap-1.5 px-4 py-2.5 hover:bg-bg-hover">
                                        <span className="flex min-w-0 items-center gap-2">
                                             <ProjectAvatar title={project.title} src={project.avatarUrl ?? undefined} />
                                             <span className="flex-1 truncate text-body text-fg">{project.title}</span>
                                             <span className="text-caption text-fg-subtle tabular-nums">
                                                  {p.done}/{p.total}
                                             </span>
                                        </span>
                                        <span
                                             role="progressbar"
                                             aria-label={`Postęp: ${project.title}`}
                                             aria-valuemin={0}
                                             aria-valuemax={p.total}
                                             aria-valuenow={p.done}
                                             className="h-1 overflow-hidden rounded-full bg-bg-active"
                                        >
                                             <span className="block h-full rounded-full bg-accent" style={{ width: `${share * 100}%` }} />
                                        </span>
                                   </Link>
                              </li>
                         );
                    })}
               </ul>
          </DashboardCard>
     );
}
