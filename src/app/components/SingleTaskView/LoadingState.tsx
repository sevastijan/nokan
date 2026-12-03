interface LoadingStateProps {
     message: string;
     isError?: boolean;
}

export const LoadingState = ({ message, isError = false }: LoadingStateProps) => {
     return (
          <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50">
               <div className={`p-4 bg-bg-raised rounded-lg border border-border-control ${isError ? 'text-danger' : 'text-fg'}`}>{message}</div>
          </div>
     );
};
