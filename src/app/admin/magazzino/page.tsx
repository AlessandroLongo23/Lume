'use client';

import { useState, useEffect, useMemo } from 'react';
import { Package, Tags, Truck, Factory, Plus, Archive, ArrowDownToLine, Trash2 } from 'lucide-react';
import { useProductsStore } from '@/lib/stores/products';
import { useProductCategoriesStore } from '@/lib/stores/product_categories';
import { useSuppliersStore } from '@/lib/stores/suppliers';
import { useManufacturersStore } from '@/lib/stores/manufacturers';
import { ProductsTab } from '@/lib/components/admin/magazzino/ProductsTab';
import { CategorieTab } from '@/lib/components/admin/magazzino/CategorieTab';
import { FornitoriTab } from '@/lib/components/admin/magazzino/FornitoriTab';
import { MarchiTab } from '@/lib/components/admin/magazzino/MarchiTab';
import { ProductModal } from '@/lib/components/admin/magazzino/ProductModal';
import { PageHeader } from '@/lib/components/shared/ui/PageHeader';
import { Button } from '@/lib/components/shared/ui/Button';
import { TableSkeleton } from '@/lib/components/shared/ui/TableSkeleton';
import { TabBar, TabButton } from '@/lib/components/shared/ui/Tabs';
import { ConciergeImportModal } from '@/lib/components/shared/ui/ConciergeImportModal';
import { DeleteAllModal } from '@/lib/components/shared/ui/modals/DeleteAllModal';
import { DropdownMenu, type DropdownMenuItem } from '@/lib/components/shared/ui/DropdownMenu';
import { useRouter, useSearchParams } from 'next/navigation';
import { useOrderedTabs } from '@/lib/hooks/useOrderedTabs';
import { TAB_DEFAULTS } from '@/lib/const/tab-defaults';
import { emitTourEvent } from '@/lib/tutorials/tourEvents';

type Tab = 'prodotti' | 'categorie' | 'fornitori' | 'marchi';

const TAB_META: Record<Tab, { label: string; icon: React.ElementType }> = {
  prodotti: { label: 'Prodotti', icon: Package },
  categorie: { label: 'Categorie', icon: Tags },
  fornitori: { label: 'Fornitori', icon: Truck },
  marchi: { label: 'Marchi', icon: Factory },
};

const IMPORT_ENTITY_FOR_TAB = {
  prodotti: { entity: 'products' as const, label: 'Importa prodotti' },
  categorie: { entity: 'productCategories' as const, label: 'Importa categorie' },
  fornitori: { entity: 'suppliers' as const, label: 'Importa fornitori' },
  marchi: { entity: 'manufacturers' as const, label: 'Importa marchi' },
};

const DEFAULT_ORDER = TAB_DEFAULTS.magazzino as readonly Tab[];

export default function MagazzinoPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { visible } = useOrderedTabs<Tab>('magazzino', DEFAULT_ORDER);
  const [userTab, setUserTab] = useState<Tab | null>(null);
  const activeTab: Tab = userTab && visible.includes(userTab) ? userTab : visible[0];
  const setActiveTab = (t: Tab) => setUserTab(t);
  const [trackInventory, setTrackInventory] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [categorieAddTrigger, setCategorieAddTrigger] = useState(0);
  const [fornitoriAddTrigger, setFornitoriAddTrigger] = useState(0);
  const [marchiAddTrigger, setMarchiAddTrigger] = useState(0);

  const [productsShowArchived, setProductsShowArchived] = useState(false);
  const [categoriesShowArchived, setCategoriesShowArchived] = useState(false);

  const fetchProducts = useProductsStore((s) => s.fetchProducts);
  const deleteAllProducts = useProductsStore((s) => s.deleteAllProducts);
  const fetchProductCategories = useProductCategoriesStore((s) => s.fetchProductCategories);
  const fetchSuppliers = useSuppliersStore((s) => s.fetchSuppliers);
  const fetchManufacturers = useManufacturersStore((s) => s.fetchManufacturers);
  const products = useProductsStore((s) => s.products);
  const isProductsLoading = useProductsStore((s) => s.isLoading);
  const categories = useProductCategoriesStore((s) => s.product_categories);
  const suppliers = useSuppliersStore((s) => s.suppliers);
  const manufacturers = useManufacturersStore((s) => s.manufacturers);

  useEffect(() => {
    fetchProducts();
    fetchProductCategories();
    fetchSuppliers();
    fetchManufacturers();

    fetch('/api/settings')
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.track_inventory === 'boolean') setTrackInventory(data.track_inventory);
      })
      .catch(() => {});
  }, [fetchProducts, fetchProductCategories, fetchSuppliers, fetchManufacturers]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setActiveTab('prodotti');
      setModalOpen(true);
      router.replace('/admin/magazzino');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const productsArchivedCount = products.filter((p) => p.isArchived).length;
  const categoriesArchivedCount = categories.filter((c) => c.isArchived).length;

  const visibleProducts = useMemo(
    () => products.filter((p) => (productsShowArchived ? p.isArchived : !p.isArchived)),
    [products, productsShowArchived]
  );

  const visibleCategories = useMemo(
    () => categories.filter((c) => (categoriesShowArchived ? c.isArchived : !c.isArchived)),
    [categories, categoriesShowArchived]
  );

  const openAddSheet = () => { setModalOpen(true); };

  const archivableTab = activeTab === 'prodotti' || activeTab === 'categorie';
  const tabShowArchived = activeTab === 'prodotti' ? productsShowArchived : categoriesShowArchived;
  const toggleTabShowArchived = () => {
    if (activeTab === 'prodotti') setProductsShowArchived((v) => !v);
    else if (activeTab === 'categorie') setCategoriesShowArchived((v) => !v);
  };
  const tabArchivedCount = activeTab === 'prodotti' ? productsArchivedCount : categoriesArchivedCount;
  const entityLabel = activeTab === 'prodotti' ? 'prodotti' : 'categorie';

  const menuItems: DropdownMenuItem[] = [
    ...(archivableTab
      ? ([{
          label: tabShowArchived ? `Mostra ${entityLabel} attivi` : `Mostra ${entityLabel} archiviati`,
          icon: Archive,
          onClick: toggleTabShowArchived,
          badge: tabArchivedCount > 0 ? tabArchivedCount : undefined,
        }] as DropdownMenuItem[])
      : []),
    { label: IMPORT_ENTITY_FOR_TAB[activeTab].label, icon: ArrowDownToLine, onClick: () => setShowImport(true) },
    ...(activeTab === 'prodotti' && products.length > 0
      ? ([{ label: 'Elimina tutti', icon: Trash2, onClick: () => setShowDeleteAll(true), destructive: true }] as DropdownMenuItem[])
      : []),
  ];

  return (
    <>
      <ProductModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        trackInventory={trackInventory}
      />
      <ConciergeImportModal
        isOpen={showImport}
        onClose={() => setShowImport(false)}
        entity={IMPORT_ENTITY_FOR_TAB[activeTab].entity}
      />
      <DeleteAllModal
        isOpen={showDeleteAll}
        onClose={() => setShowDeleteAll(false)}
        entityLabel="prodotti"
        count={products.length}
        cascadeNotice={
          <>
            Le vendite già registrate nelle fiche restano, con nome e prezzo. I prodotti
            vengono tolti dagli <strong>ordini ai fornitori</strong> e dai servizi che li utilizzano.
          </>
        }
        onConfirm={deleteAllProducts}
      />

      <div className="flex-1 min-h-0 flex flex-col gap-6" data-tour="magazzino-page">
        <PageHeader
          title="Magazzino"
          subtitle="Sai sempre cosa c'è in scorta, e cosa sta finendo."
          actions={
            <>
              {activeTab === 'prodotti' ? (
                <Button variant="primary" leadingIcon={Plus} onClick={openAddSheet} data-tour="action-product-create">
                  Nuovo Prodotto
                </Button>
              ) : activeTab === 'categorie' ? (
                <Button variant="primary" leadingIcon={Plus} onClick={() => setCategorieAddTrigger((n) => n + 1)} data-tour="action-product-category-create">
                  Nuova Categoria
                </Button>
              ) : activeTab === 'fornitori' ? (
                <Button variant="primary" leadingIcon={Plus} onClick={() => setFornitoriAddTrigger((n) => n + 1)} data-tour="action-supplier-create">
                  Nuovo Fornitore
                </Button>
              ) : (
                <Button variant="primary" leadingIcon={Plus} onClick={() => setMarchiAddTrigger((n) => n + 1)} data-tour="action-manufacturer-create">
                  Nuovo Marchio
                </Button>
              )}
              <DropdownMenu items={menuItems} />
            </>
          }
        />

        {/* Tab nav */}
        <TabBar label="Sezioni del magazzino">
          {visible.map((id) => {
            const { label, icon: Icon } = TAB_META[id];
            const isActive = activeTab === id;
            const archivedForTab =
              id === 'prodotti' ? productsShowArchived :
              id === 'categorie' ? categoriesShowArchived : false;
            const archivedCountForTab =
              id === 'prodotti' ? productsArchivedCount :
              id === 'categorie' ? categoriesArchivedCount : 0;
            const totalForTab =
              id === 'prodotti' ? (productsShowArchived ? productsArchivedCount : products.length - productsArchivedCount) :
              id === 'categorie' ? (categoriesShowArchived ? categoriesArchivedCount : categories.length - categoriesArchivedCount) :
              id === 'fornitori' ? suppliers.length :
              manufacturers.length;
            const displayLabel = archivedForTab ? `${label} archiviati` : label;
            return (
              <TabButton
                key={id}
                active={isActive}
                data-tour={`tab-magazzino-${id}`}
                count={archivedForTab ? (archivedCountForTab > 0 ? archivedCountForTab : undefined) : totalForTab}
                onClick={() => { setActiveTab(id); emitTourEvent(`magazzino:tab-${id}`); }}
              >
                <Icon />
                {displayLabel}
              </TabButton>
            );
          })}
        </TabBar>

        {/* Tab content */}
        {activeTab === 'prodotti' && (
          // Skeleton on the first load only: a realtime refetch must not unmount the list and its filters.
          isProductsLoading && products.length === 0 ? (
            <TableSkeleton />
          ) : (
            <ProductsTab
              products={visibleProducts}
              onAdd={openAddSheet}
              showArchived={productsShowArchived}
            />
          )
        )}
        {activeTab === 'categorie' && (
          <CategorieTab
            addTrigger={categorieAddTrigger}
            categories={visibleCategories}
            showArchived={categoriesShowArchived}
          />
        )}
        {activeTab === 'fornitori' && <FornitoriTab addTrigger={fornitoriAddTrigger} />}
        {activeTab === 'marchi' && <MarchiTab addTrigger={marchiAddTrigger} />}
      </div>
    </>
  );
}
