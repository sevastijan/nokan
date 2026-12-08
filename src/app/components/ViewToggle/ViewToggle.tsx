"use client";

import { CalendarIcon, LayoutGridIcon } from 'lucide-react';
import Button from "../Button/Button";
import { ViewToggleProps } from "./types";

const ViewToggle = ({ showCalendar, setShowCalendar }: ViewToggleProps) => {
  return (
    <div className="flex items-center bg-bg-active/50 rounded-lg p-1 border border-border-control/50">
      <Button
        variant={!showCalendar ? "primary" : "ghost"}
        size="sm"
        onClick={() => setShowCalendar(false)}
        className={`flex items-center gap-2 rounded-md transition-all ${
          !showCalendar
            ? "!bg-bg-active !text-fg shadow-sm border-border-control"
            : "!text-fg-muted hover:!text-fg !bg-transparent hover:!bg-bg-active/50"
        }`}
      >
        <LayoutGridIcon className="w-4 h-4" />
        Board
      </Button>

      <Button
        variant={showCalendar ? "primary" : "ghost"}
        size="sm"
        onClick={() => setShowCalendar(true)}
        className={`flex items-center gap-2 rounded-md transition-all ${
          showCalendar
            ? "!bg-bg-active !text-fg shadow-sm border-border-control"
            : "!text-fg-muted hover:!text-fg !bg-transparent hover:!bg-bg-active/50"
        }`}
      >
        <CalendarIcon className="w-4 h-4" />
        Calendar
      </Button>
    </div>
  );
};

export default ViewToggle;
