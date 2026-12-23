import type { Service } from '@/lib/types/Service';
import type { ServiceCategory } from '@/lib/types/ServiceCategory';
import type { ExportColumn } from '@/lib/utils/tableExport';

/** What a service export contains, shared by the table's export menu and the page menu. */
export function serviceExportColumns(
  categories: ServiceCategory[],
  usageCounts?: Map<string, number>,
): ExportColumn<Service>[] {
  return [
    { label: 'Nome', accessor: (s) => s.name },
    { label: 'Categoria', accessor: (s) => categories.find((c) => c.id === s.category_id)?.name ?? '' },
    { label: 'Durata (min)', accessor: (s) => s.duration },
    { label: 'Prezzo (€)', accessor: (s) => s.price },
    { label: 'Costo prodotti (€)', accessor: (s) => s.product_cost },
    { label: 'Margine (€)', accessor: (s) => s.price - s.product_cost },
    { label: 'Esecuzioni', accessor: (s) => usageCounts?.get(s.id) ?? 0 },
    { label: 'Descrizione', accessor: (s) => s.description },
  ];
}

export const SERVICE_CATEGORY_EXPORT_COLUMNS: ExportColumn<ServiceCategory>[] = [
  { label: 'Nome', accessor: (c) => c.name },
  { label: 'Descrizione', accessor: (c) => c.description },
  { label: 'Colore', accessor: (c) => c.color },
  { label: 'Servizi', accessor: (c) => c.service_count ?? 0 },
];
