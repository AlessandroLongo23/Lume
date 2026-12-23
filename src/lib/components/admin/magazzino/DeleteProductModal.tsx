'use client';

import { useState } from 'react';
import { Archive } from 'lucide-react';
import { DeleteModal } from '@/lib/components/shared/ui/modals/DeleteModal';
import { useProductsStore } from '@/lib/stores/products';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import type { Product } from '@/lib/types/Product';

interface DeleteProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedProduct: Product | null;
}

export function DeleteProductModal({ isOpen, onClose, selectedProduct }: DeleteProductModalProps) {
  const deleteProduct = useProductsStore((s) => s.deleteProduct);
  const archiveProduct = useProductsStore((s) => s.archiveProduct);
  const fetchProducts = useProductsStore((s) => s.fetchProducts);
  const [busy, setBusy] = useState(false);
  const isArchived = selectedProduct?.isArchived ?? false;

  const handleDelete = async () => {
    if (!selectedProduct) return;
    setBusy(true);
    try {
      await deleteProduct(selectedProduct.id);
      await fetchProducts();
      messagePopup.getState().success('Prodotto eliminato.');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Errore durante l'eliminazione.";
      messagePopup.getState().error(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async () => {
    if (!selectedProduct) return;
    try {
      await archiveProduct(selectedProduct.id);
      messagePopup.getState().success('Prodotto archiviato con successo.');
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
      title="Elimina prodotto"
      subtitle="Azione irreversibile: leggi con attenzione."
      confirmText="Elimina prodotto"
      confirmPhrase={selectedProduct?.name ?? ''}
      warning={
        <>
          <strong>Attenzione:</strong> il prodotto <strong>{selectedProduct?.name}</strong> sparirà dal magazzino e{' '}
          <strong>dagli ordini ai fornitori</strong>, e non potrà essere recuperato. Le vendite già registrate nelle
          fiche restano, con nome e prezzo.
        </>
      }
      tip={!isArchived && (
        <>
          <strong>Consiglio:</strong> usa <strong>Archivia</strong> per nascondere il prodotto senza toccare gli
          ordini.
        </>
      )}
      alternative={isArchived ? undefined : { label: 'Archivia', icon: Archive, onClick: handleArchive }}
    />
  );
}
