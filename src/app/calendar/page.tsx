'use client';

import Calendar from '@/app/components/Calendar/Calendar';

/**
 * Calendar page: full-bleed content under the shell header.
 */
const CalendarPage = () => {
     return (
          <div className="w-full px-4 py-6 md:px-6">
               <Calendar />
          </div>
     );
};

export default CalendarPage;
