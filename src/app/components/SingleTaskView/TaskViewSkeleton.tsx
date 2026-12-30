/** Placeholder of a card that is still loading. */
const TaskViewSkeleton = () => (
     <div role="status" aria-label="Wczytuję zadanie" className="flex w-full max-w-[820px] flex-1 flex-col gap-5 px-5 pt-16 pb-8 md:px-8">
          <div className="h-8 w-2/3 animate-pulse rounded-md bg-bg-hover" />
          <div className="flex gap-1.5">
               {[96, 80, 104, 72].map((width) => (
                    <div key={width} className="h-9 animate-pulse rounded-full bg-bg-hover" style={{ width }} />
               ))}
          </div>
          <div className="h-44 animate-pulse rounded-xl bg-bg-hover" />
     </div>
);

export default TaskViewSkeleton;
