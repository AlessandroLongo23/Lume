import type { Client } from '@/lib/types/Client';
import type { ClientStat } from '@/lib/types/ClientStat';
import type { ExportColumn } from '@/lib/utils/tableExport';

/** What a client export contains: flat primitives, shared by the table's export menu and the page menu. */
export function clientExportColumns(stats: Record<string, ClientStat>): ExportColumn<Client>[] {
  return [
    { label: 'Nome', accessor: (c) => c.firstName },
    { label: 'Cognome', accessor: (c) => c.lastName },
    { label: 'Email', accessor: (c) => c.email },
    { label: 'Prefisso', accessor: (c) => c.phonePrefix },
    { label: 'Telefono', accessor: (c) => c.phoneNumber },
    { label: 'Genere', accessor: (c) => (c.gender === 'M' ? 'Uomo' : c.gender === 'F' ? 'Donna' : '') },
    { label: 'Data di nascita', accessor: (c) => (c.birthDate ? new Date(c.birthDate) : null) },
    { label: 'Turista', accessor: (c) => c.isTourist },
    { label: 'Visite', accessor: (c) => stats[c.id]?.visit_count ?? 0 },
    { label: 'Speso (€)', accessor: (c) => stats[c.id]?.total_spent ?? 0 },
    { label: 'Scontrino medio (€)', accessor: (c) => stats[c.id]?.avg_ticket ?? 0 },
    { label: 'Prima visita', accessor: (c) => stats[c.id]?.first_visit ?? null },
    { label: 'Ultima visita', accessor: (c) => stats[c.id]?.last_visit ?? null },
    { label: 'Cliente dal', accessor: (c) => (c.created_at ? new Date(c.created_at) : null) },
    { label: 'Servizio preferito', accessor: (c) => stats[c.id]?.top_service_name ?? '' },
    { label: 'Operatore preferito', accessor: (c) => stats[c.id]?.top_operator_name ?? '' },
  ];
}
