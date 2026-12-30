'use client';

import { Suspense } from 'react';
import Calendar from '@/app/components/Calendar/Calendar';

/**
 * Calendar page: tasks with dates and next steps of leads.
 */
const CalendarPage = () => {
     return (
          <Suspense>
               <Calendar />
          </Suspense>
     );
};

export default CalendarPage;
