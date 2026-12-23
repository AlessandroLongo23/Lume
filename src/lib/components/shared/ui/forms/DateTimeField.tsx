'use client';

import { useState } from 'react';
import { DateField } from './DateField';

/** `yyyy-MM-ddTHH:mm` as [date, time]. */
function split(value: string): [string, string] {
  const [d = '', t = ''] = value.split('T');
  return [d, t.slice(0, 5)];
}

interface DateTimeFieldProps {
  /** `yyyy-MM-ddTHH:mm`, or '' when empty or half-typed. */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  'aria-label'?: string;
}

/**
 * A date and a time on the field surface, in Italian format (dd/MM/yyyy and
 * 24h), replacing the browser's `datetime-local`, which follows the browser
 * language and shows mm/dd/yyyy on English systems.
 */
export function DateTimeField({ value, onChange, id, 'aria-label': ariaLabel }: DateTimeFieldProps) {
  const [date, setDate] = useState(() => split(value)[0]);
  const [time, setTime] = useState(() => split(value)[1]);
  const [seenValue, setSeenValue] = useState(value);

  // Follow the parent's value. An empty one that comes from our own half-typed
  // edit leaves the other half alone: typing a new date must not lose the time.
  if (value !== seenValue) {
    setSeenValue(value);
    if (value) {
      const [d, t] = split(value);
      setDate(d);
      setTime(t);
    } else if (date && time) {
      setDate('');
      setTime('');
    }
  }

  const update = (d: string, t: string) => {
    setDate(d);
    setTime(t);
    onChange(d && t ? `${d}T${t}` : '');
  };
  return (
    <div className="flex gap-2">
      <DateField
        id={id}
        aria-label={ariaLabel ? `${ariaLabel}, data` : 'Data'}
        value={date}
        // A first date with no time yet starts at midnight, as a complete value.
        onChange={(d) => update(d, d && !time ? '00:00' : time)}
        className="flex-1 min-w-0"
      />
      <input
        type="time"
        step={300}
        aria-label={ariaLabel ? `${ariaLabel}, ora` : 'Ora'}
        value={time}
        onChange={(e) => update(date, e.target.value)}
        className="control control-md w-28 shrink-0 tabular-nums"
      />
    </div>
  );
}
