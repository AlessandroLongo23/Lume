'use client';

import { useState } from 'react';
import { Archive } from 'lucide-react';
import { DeleteModal } from '@/lib/components/shared/ui/modals/DeleteModal';
import { useServiceCategoriesStore } from '@/lib/stores/service_categories';
import { useServicesStore } from '@/lib/stores/services';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import type { ServiceCategory } from '@/lib/types/ServiceCategory';

interface DeleteCategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  category: ServiceCategory | null;
}

export function DeleteCategoryModal({ isOpen, onClose, category }: DeleteCategoryModalProps) {
  const deleteCategory = useServiceCategoriesStore((s) => s.deleteServiceCategory);
  const archiveCategory = useServiceCategoriesStore((s) => s.archiveServiceCategory);
  const fetchCategories = useServiceCategoriesStore((s) => s.fetchServiceCategories);
  const fetchServices = useServicesStore((s) => s.fetchServices);
  const [busy, setBusy] = useState(false);
  const serviceCount = category?.service_count ?? 0;
  const isArchived = category?.isArchived ?? false;

  const handleDelete = async () => {
    if (!category) return;
    setBusy(true);
    try {
      await deleteCategory(category.id);
      await Promise.all([fetchCategories(), fetchServices()]);
      messagePopup.getState().success('Categoria eliminata.');
      onClose();
    } catch {
      messagePopup.getState().error("Errore durante l'eliminazione.");
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async () => {
    if (!category) return;
    try {
      await archiveCategory(category.id);
      messagePopup.getState().success('Categoria archiviata con successo.');
      onClose();
    } catch {
      messagePopup.getState().error("Errore durante l'archiviazione.");
    }
  };

  return (
    <DeleteModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={handleDelete}
      busy={busy}
      title="Elimina categoria"
      subtitle="Azione irreversibile: leggi con attenzione."
      confirmText="Elimina categoria"
      confirmPhrase={category?.name ?? ''}
      warning={
        <>
          <strong>Attenzione:</strong>{' '}
          {serviceCount > 0 ? (
            <>
              con la categoria <strong>{category?.name}</strong> spariranno dal listino anche{' '}
              <strong>
                {serviceCount === 1 ? 'il servizio collegato' : `i ${serviceCount} servizi collegati`}
              </strong>
              .
            </>
          ) : (
            <>
              la categoria <strong>{category?.name}</strong> verrà eliminata.
            </>
          )}{' '}
          Questa operazione <strong>non potrà essere annullata</strong>. Le fiche già esistenti restano com&apos;erano.
        </>
      }
      tip={!isArchived && (
        <>
          <strong>Consiglio:</strong> usa <strong>Archivia</strong> per nascondere la categoria e i suoi servizi, e
          poterli ripristinare quando vuoi.
        </>
      )}
      alternative={isArchived ? undefined : { label: 'Archivia', icon: Archive, onClick: handleArchive }}
    />
  );
}
