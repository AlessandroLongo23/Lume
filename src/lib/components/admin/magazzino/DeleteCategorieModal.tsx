'use client';

import { useState } from 'react';
import { Archive } from 'lucide-react';
import { DeleteModal } from '@/lib/components/shared/ui/modals/DeleteModal';
import { useProductCategoriesStore } from '@/lib/stores/product_categories';
import { useProductsStore } from '@/lib/stores/products';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import type { ProductCategory } from '@/lib/types/ProductCategory';

interface DeleteCategorieModalProps {
  isOpen: boolean;
  onClose: () => void;
  category: ProductCategory | null;
}

export function DeleteCategorieModal({ isOpen, onClose, category }: DeleteCategorieModalProps) {
  const deleteCategory = useProductCategoriesStore((s) => s.deleteProductCategory);
  const archiveCategory = useProductCategoriesStore((s) => s.archiveProductCategory);
  const fetchCategories = useProductCategoriesStore((s) => s.fetchProductCategories);
  const fetchProducts = useProductsStore((s) => s.fetchProducts);
  const [busy, setBusy] = useState(false);
  const isArchived = category?.isArchived ?? false;

  const handleDelete = async () => {
    if (!category) return;
    setBusy(true);
    try {
      await deleteCategory(category.id);
      await Promise.all([fetchCategories(), fetchProducts()]);
      messagePopup.getState().success('Categoria eliminata.');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Errore durante l'eliminazione.";
      messagePopup.getState().error(msg);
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
          <strong>Attenzione:</strong> eliminando la categoria <strong>{category?.name}</strong> verranno eliminati anche{' '}
          <strong>tutti i suoi prodotti</strong>, che spariranno dal magazzino e dagli ordini ai fornitori. Questa
          operazione <strong>non potrà essere annullata</strong>. Le vendite già registrate nelle fiche restano.
        </>
      }
      tip={!isArchived && (
        <>
          <strong>Consiglio:</strong> usa <strong>Archivia</strong> per nascondere la categoria e i suoi prodotti senza
          toccare gli ordini.
        </>
      )}
      alternative={isArchived ? undefined : { label: 'Archivia', icon: Archive, onClick: handleArchive }}
    />
  );
}
