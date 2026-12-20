'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, subDays } from 'date-fns';
import { addMonths, subMonths, formatDateString, getWeekDays } from '@/lib/utils/date';
import { capitalize } from '@/lib/utils/string';
import { startOfMonth } from 'date-fns';
import { useCalendarStore } from '@/lib/stores/calendar';
import { Button } from '@/lib/components/shared/ui/Button';
import { ToggleButton } from '@/lib/components/shared/ui/ToggleButton';
import { CalendarDatePicker } from './CalendarDatePicker';
import { OperatorFilterButton } from './OperatorFilterButton';
import { HoveredTimePreview } from './CalendarHeader';
import type { Operator } from '@/lib/types/Operator';

const VIEW_VALUES = ['day', 'week', 'month'] as const;
const VIEW_LABELS = ['Giorno', 'Settimana', 'Mese'];

type CalendarView = (typeof VIEW_VALUES)[number];

interface CalendarToolbarProps {
  onAddFerie?: (operator: Operator) => void;
}

export function CalendarToolbar({ onAddFerie }: CalendarToolbarProps = {}) {
  const { currentView, selectedDate, currentMonth } = useCalendarStore();
  const { setView, setSelectedDate, setCurrentMonth } = useCalendarStore();

  function navigatePrev() {
    if (currentView === 'day') setSelectedDate(subDays(selectedDate, 1));
    else if (currentView === 'week') setSelectedDate(subDays(selectedDate, 7));
    else setCurrentMonth(subMonths(currentMonth, 1));
  }

  function navigateNext() {
    if (currentView === 'day') setSelectedDate(addDays(selectedDate, 1));
    else if (currentView === 'week') setSelectedDate(addDays(selectedDate, 7));
    else setCurrentMonth(addMonths(currentMonth, 1));
  }

  function goToToday() {
    const today = new Date();
    setSelectedDate(today);
    setCurrentMonth(today);
  }

  function getDateLabel(): string {
    if (currentView === 'day') {
      return capitalize(formatDateString(selectedDate, 'EEEE, d MMMM yyyy'));
    }
    if (currentView === 'week') {
      const days = getWeekDays(selectedDate);
      const start = days[0];
      const end = days[6];
      return `${formatDateString(start, 'd MMM')} – ${formatDateString(end, 'd MMM yyyy')}`;
    }
    return capitalize(formatDateString(currentMonth, 'MMMM yyyy'));
  }

  function handleViewChange(view: CalendarView) {
    setView(view);
  }

  return (
    // Three columns from lg up: hover readout | date navigation, centred | view toggle.
    // The two side columns share the free width equally, so the middle one is
    // centred on the toolbar whatever their contents. Below lg it wraps.
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 pb-3 lg:grid lg:grid-cols-[1fr_auto_1fr]">

      {/* Left: live hover readout */}
      <div className="hidden lg:flex items-center min-w-0">
        <div className="hidden xl:block">
          <HoveredTimePreview />
        </div>
      </div>

      {/* Centre: prev / date title (click opens the date picker, with "Torna a oggi") / next */}
      <div data-tour="calendar-date-nav" className="flex items-center justify-center gap-1 min-w-0">
        <Button
          variant="ghost"
          iconOnly
          aria-label="Precedente"
          onClick={navigatePrev}
        >
          <ChevronLeft />
        </Button>

        {/* Date label opens a dropdown to pick year / month / day */}
        <CalendarDatePicker
          label={getDateLabel()}
          shortLabel={currentView === 'day' ? formatDateString(selectedDate, 'd MMMM yyyy') : undefined}
          selectedDate={selectedDate}
          currentMonth={currentMonth}
          monthOnly={currentView === 'month'}
          onSelect={(date) => {
            if (currentView === 'month') {
              setCurrentMonth(startOfMonth(date));
            } else {
              setSelectedDate(date);
              setCurrentMonth(date);
            }
          }}
          onGoToToday={goToToday}
        />

        <Button
          variant="ghost"
          iconOnly
          aria-label="Successivo"
          onClick={navigateNext}
        >
          <ChevronRight />
        </Button>
      </div>

      {/* Right: view toggle + operator filter */}
      <div className="ml-auto lg:ml-0 flex items-center justify-end gap-2 min-w-0">
        <ToggleButton
          ariaLabel="Vista del calendario"
          options={[...VIEW_VALUES]}
          value={currentView}
          onChange={(v) => handleViewChange(v as CalendarView)}
          labels={VIEW_LABELS}
          className="shrink-0"
          dataTour="calendar-view-toggle"
        />
        <OperatorFilterButton onAddFerie={onAddFerie} />
      </div>
    </div>
  );
}
