'use client';

import { useMemo } from 'react';
import { birthdayKeysOn, getMonthDays, weekDays } from '@/lib/utils/date';
import { useClientsStore } from '@/lib/stores/clients';
import { useFichesStore } from '@/lib/stores/fiches';
import { useFicheServicesStore } from '@/lib/stores/fiche_services';
import { useFicheProductsStore } from '@/lib/stores/fiche_products';
import { useCouponsStore } from '@/lib/stores/coupons';
import { useCalendarStore } from '@/lib/stores/calendar';
import { FicheStatus } from '@/lib/types/ficheStatus';
import { amountDue, sumLines } from '@/lib/utils/fiche-total';
import { groupBy } from '@/lib/utils/group-by';
import { MonthViewDay } from './MonthViewDay';

interface MonthViewProps {
  currentMonth: Date;
  selectedDate: Date;
  onDayClick: (day: Date) => void;
}

interface DayMetrics {
  totalMinutes: number;
  totalEarnings: number;
  operatorMinutes: number;
  operatorEarnings: number;
}

export function MonthView({ currentMonth, selectedDate, onDayClick }: MonthViewProps) {
  const fiches = useFichesStore((s) => s.fiches);
  const ficheServices = useFicheServicesStore((s) => s.fiche_services);
  const ficheProducts = useFicheProductsStore((s) => s.fiche_products);
  const redemptions = useCouponsStore((s) => s.redemptions);
  const selectedOperatorIds = useCalendarStore((s) => s.selectedOperatorIds);
  // null = all operators (no filter); a Set means the user picked a specific subset (any size).
  const operatorFilter = useMemo(
    () => (selectedOperatorIds === null ? null : new Set(selectedOperatorIds)),
    [selectedOperatorIds],
  );
  const monthDays = useMemo(() => getMonthDays(currentMonth), [currentMonth]);

  const clients = useClientsStore((s) => s.clients);
  // Keyed by "MM-dd", read from the text of the date so no time zone can move it.
  const birthdays = useMemo(
    () =>
      groupBy(
        clients
          .filter((c) => c.birthDate && !c.isArchived)
          .sort((a, b) => a.getFullName().localeCompare(b.getFullName(), 'it')),
        (c) => c.birthDate?.slice(5, 10),
      ),
    [clients],
  );

  // What each day is worth, from what was charged on its fiches: line prices,
  // products, manual totals and coupons, never today's price list.
  const dayMetrics = useMemo(() => {
    const metrics = new Map<string, DayMetrics>(
      monthDays.map(({ date }) => [
        date.toDateString(),
        { totalMinutes: 0, totalEarnings: 0, operatorMinutes: 0, operatorEarnings: 0 },
      ]),
    );
    const servicesByFiche = groupBy(ficheServices, (fs) => fs.fiche_id);
    const productsByFiche = groupBy(ficheProducts, (fp) => fp.fiche_id);
    const redemptionsByFiche = groupBy(redemptions, (r) => r.fiche_id);

    for (const fiche of fiches) {
      if (fiche.status === FicheStatus.CANCELLED) continue;
      const lines = servicesByFiche.get(fiche.id) ?? [];
      const subtotal = sumLines(lines, productsByFiche.get(fiche.id) ?? []);
      const coupons = (redemptionsByFiche.get(fiche.id) ?? []).reduce((sum, r) => sum + r.amount_applied, 0);
      const total = amountDue(subtotal, fiche.total_override, coupons);
      const day = metrics.get(new Date(fiche.datetime).toDateString());
      if (day) day.totalEarnings += total;

      for (const fs of lines) {
        const isOperator = !!operatorFilter && !!fs.operator_id && operatorFilter.has(fs.operator_id);
        // Booked time belongs to the day of the service, which can be dragged on its own.
        const serviceDay = metrics.get(new Date(fs.start_time).toDateString());
        if (serviceDay) {
          serviceDay.totalMinutes += fs.duration;
          if (isOperator) serviceDay.operatorMinutes += fs.duration;
        }
        // A discount on the whole fiche weighs on each line in proportion.
        if (day && isOperator && subtotal > 0) day.operatorEarnings += (fs.final_price * total) / subtotal;
      }
    }

    return metrics;
  }, [fiches, ficheServices, ficheProducts, redemptions, monthDays, operatorFilter]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="grid grid-cols-7">
        {weekDays.map((day) => (
          <div key={day} className="px-2 py-2 text-xs text-[var(--lume-text-secondary)] border-b border-line">
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0 border-b border-line">
        {monthDays.map((day, i) => {
          const metrics = dayMetrics.get(day.date.toDateString())
            ?? { totalMinutes: 0, totalEarnings: 0, operatorMinutes: 0, operatorEarnings: 0 };
          return (
            <MonthViewDay
              key={i}
              day={day.date}
              isCurrentMonth={day.isCurrentMonth}
              selectedDate={selectedDate}
              totalMinutes={metrics.totalMinutes}
              totalEarnings={metrics.totalEarnings}
              operatorMinutes={operatorFilter ? metrics.operatorMinutes : null}
              operatorEarnings={operatorFilter ? metrics.operatorEarnings : null}
              birthdays={birthdayKeysOn(day.date).flatMap((key) => birthdays.get(key) ?? [])}
              onClick={onDayClick}
            />
          );
        })}
      </div>
    </div>
  );
}
