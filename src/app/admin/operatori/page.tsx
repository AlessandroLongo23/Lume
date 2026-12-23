'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { UserPlus, Archive, Users, ArrowDownToLine, Trash2 } from 'lucide-react';
import { useOperatorsStore } from '@/lib/stores/operators';
import { EmptyState } from '@/lib/components/shared/ui/EmptyState';
import { TableSkeleton } from '@/lib/components/shared/ui/TableSkeleton';
import { ConciergeImportModal } from '@/lib/components/shared/ui/ConciergeImportModal';
import { DeleteAllModal } from '@/lib/components/shared/ui/modals/DeleteAllModal';
import { AddOperatorModal } from '@/lib/components/admin/operators/AddOperatorModal';
import { EditOperatorModal } from '@/lib/components/admin/operators/EditOperatorModal';
import { DeleteOperatorModal } from '@/lib/components/admin/operators/DeleteOperatorModal';
import { OperatorsTable } from '@/lib/components/admin/operators/OperatorsTable';
import { Button } from '@/lib/components/shared/ui/Button';
import { PageHeader } from '@/lib/components/shared/ui/PageHeader';
import { DropdownMenu, type DropdownMenuItem } from '@/lib/components/shared/ui/DropdownMenu';
import type { Operator } from '@/lib/types/Operator';
import { useOperatorLimitGate } from '@/lib/hooks/useOperatorLimitGate';

export default function OperatoriPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const operators = useOperatorsStore((s) => s.operators);
  const isLoading = useOperatorsStore((s) => s.isLoading);
  const showArchived = useOperatorsStore((s) => s.showArchived);
  const setShowArchived = useOperatorsStore((s) => s.setShowArchived);
  const deleteAllOperators = useOperatorsStore((s) => s.deleteAllOperators);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [commandTarget, setCommandTarget] = useState<Operator | null>(null);
  const [editedOperator, setEditedOperator] = useState<Partial<Operator>>({});
  const [commandMode, setCommandMode] = useState<'edit' | 'delete' | null>(null);
  const gateOperatorLimit = useOperatorLimitGate();
  // A full plan opens the plans page in place of the form.
  const openAdd = () => gateOperatorLimit(() => setShowAdd(true));

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      router.replace('/admin/operatori');
      openAdd();
      return;
    }
    const editId = searchParams.get('edit');
    if (editId) {
      const op = useOperatorsStore.getState().operators.find((o) => o.id === editId);
      if (op) { setCommandTarget(op); setEditedOperator(op); setCommandMode('edit'); }
      router.replace('/admin/operatori');
      return;
    }
    const deleteId = searchParams.get('delete');
    if (deleteId) {
      const op = useOperatorsStore.getState().operators.find((o) => o.id === deleteId);
      if (op) { setCommandTarget(op); setCommandMode('delete'); }
      router.replace('/admin/operatori');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const archivedCount = operators.filter((o) => o.isArchived).length;

  const visibleOperators = useMemo(
    () => operators.filter((o) => (showArchived ? o.isArchived : !o.isArchived)),
    [operators, showArchived]
  );

  const menuItems: DropdownMenuItem[] = [
    {
      label: showArchived ? 'Mostra operatori attivi' : 'Mostra operatori archiviati',
      icon: Archive,
      onClick: () => setShowArchived(!showArchived),
      badge: archivedCount > 0 ? archivedCount : undefined,
    },
    { label: 'Importa dati', icon: ArrowDownToLine, onClick: () => setShowImport(true) },
    ...(operators.length > 0
      ? ([{ label: 'Elimina tutti', icon: Trash2, onClick: () => setShowDeleteAll(true), destructive: true }] as DropdownMenuItem[])
      : []),
  ];

  return (
    <>
      <AddOperatorModal isOpen={showAdd} onClose={() => setShowAdd(false)} />
      <EditOperatorModal
        isOpen={commandMode === 'edit'}
        onClose={() => { setCommandMode(null); setCommandTarget(null); }}
        editedOperator={editedOperator}
        onEditedOperatorChange={setEditedOperator}
        selectedOperator={commandTarget}
      />
      <DeleteOperatorModal
        isOpen={commandMode === 'delete'}
        onClose={() => { setCommandMode(null); setCommandTarget(null); }}
        selectedOperator={commandTarget}
      />
      <ConciergeImportModal isOpen={showImport} onClose={() => setShowImport(false)} entity="operators" />
      <DeleteAllModal
        isOpen={showDeleteAll}
        onClose={() => setShowDeleteAll(false)}
        entityLabel="operatori"
        count={operators.length}
        cascadeNotice={
          <>
            La scheda del titolare resta. Le fiche passate restano in bilancio, senza il nome
            dell&apos;operatore. Se un operatore ha ancora <strong>appuntamenti in agenda</strong>, prima
            vanno spostati o annullati.
          </>
        }
        onConfirm={deleteAllOperators}
      />

      <div className="flex-1 min-h-0 flex flex-col gap-8" data-tour="operatori-page">
        <PageHeader
          title={showArchived ? 'Operatori archiviati' : 'Operatori'}
          subtitle="Il tuo team, turni e permessi sotto controllo."
          actions={
            <>
              <Button
                variant="primary"
                leadingIcon={UserPlus}
                onClick={openAdd}
                data-tour="action-operator-create"
              >
                Nuovo operatore
              </Button>
              <DropdownMenu items={menuItems} />
            </>
          }
        />

        {/* Skeleton on the first load only: a realtime refetch must not unmount the list and its filters. */}
        {isLoading && operators.length === 0 ? (
          <TableSkeleton />
        ) : operators.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Nessun operatore trovato"
            description="Aggiungi il tuo primo operatore per iniziare a gestire il team."
            secondaryAction={{ label: 'Importa dati', icon: ArrowDownToLine, onClick: () => setShowImport(true) }}
            action={{ label: 'Nuovo operatore', icon: UserPlus, onClick: openAdd }}
          />
        ) : (
          <OperatorsTable operators={visibleOperators} showArchived={showArchived} />
        )}
      </div>
    </>
  );
}
