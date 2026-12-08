import { LayoutGridIcon, ListIcon } from 'lucide-react';

interface BoardViewToggleProps {
  viewMode: "columns" | "list";
  onViewChange: (mode: "columns" | "list") => void;
}

const BoardViewToggle = ({ viewMode, onViewChange }: BoardViewToggleProps) => {
  return (
    <div className="flex items-center bg-bg-active/50 rounded-lg p-1">
      <button
        onClick={() => onViewChange("columns")}
        className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200 ${
          viewMode === "columns"
            ? "bg-accent text-accent-fg shadow-sm"
            : "text-fg-muted hover:text-fg hover:bg-bg-hover/50"
        }`}
      >
        <LayoutGridIcon className="w-4 h-4" />
        Columns
      </button>
      <button
        onClick={() => onViewChange("list")}
        className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-all duration-200 ${
          viewMode === "list"
            ? "bg-accent text-accent-fg shadow-sm"
            : "text-fg-muted hover:text-fg hover:bg-bg-hover/50"
        }`}
      >
        <ListIcon className="w-4 h-4" />
        List
      </button>
    </div>
  );
};

export default BoardViewToggle;
