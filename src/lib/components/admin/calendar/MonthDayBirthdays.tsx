'use client';

import Link from 'next/link';
import { Cake } from 'lucide-react';
import { Button } from '@/lib/components/shared/ui/Button';
import { HoverList } from '@/lib/components/shared/ui/HoverList';
import { ListRow } from '@/lib/components/shared/ui/list/ListBox';
import { formatDateString } from '@/lib/utils/date';
import type { Client } from '@/lib/types/Client';

/** The cake in the corner of a month cell: opens the clients with a birthday that day. */
export function MonthDayBirthdays({ day, clients }: { day: Date; clients: Client[] }) {
  const title = `Compleanni del ${formatDateString(day, 'd MMMM')}`;

  return (
    <HoverList
      title={title}
      trigger={
        <Button variant="ghost" size="sm" iconOnly tooltip={false} aria-label={title} className="absolute top-1 right-1">
          <Cake className="text-[var(--lume-brass-fg)]" aria-hidden />
        </Button>
      }
    >
      {clients.map((client) => (
        <ListRow key={client.id} asChild>
          <Link href={`/admin/clienti/${client.id}`}>
            <span className="truncate">{client.getFullName()}</span>
          </Link>
        </ListRow>
      ))}
    </HoverList>
  );
}
