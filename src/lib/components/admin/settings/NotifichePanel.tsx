'use client';

import { RotateCcw } from 'lucide-react';
import { SwitchRow } from '@/lib/components/shared/ui/forms/SwitchRow';
import { Button } from '@/lib/components/shared/ui/Button';
import { SettingsCard } from './SettingsCard';
import { usePreferencesStore } from '@/lib/stores/preferences';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { FACTORY_PREFERENCES } from '@/lib/const/factory-defaults';

type Key = 'lowStock' | 'newBooking' | 'birthdays' | 'dailyDigest';

const ITEMS: { key: Key; label: string; description: string }[] = [
  {
    key: 'lowStock',
    label: 'Scorte sotto soglia',
    description: 'Avvisi quando un prodotto scende sotto la soglia minima.',
  },
  {
    key: 'newBooking',
    label: 'Nuove prenotazioni',
    description: 'Notifica appena un nuovo appuntamento entra in calendario.',
  },
  {
    key: 'birthdays',
    label: 'Compleanni dei clienti',
    description: 'La mattina del compleanno, con il nome del cliente.',
  },
  {
    key: 'dailyDigest',
    label: 'Riepilogo giornaliero',
    description: 'Riepilogo email delle prenotazioni e attività della giornata.',
  },
];

export function NotifichePanel() {
  const preferences = usePreferencesStore((s) => s.preferences);
  const updatePreferences = usePreferencesStore((s) => s.updatePreferences);

  const fac = FACTORY_PREFERENCES.notifications;
  const current = (k: Key) => preferences.notifications?.[k] ?? fac[k];

  const persist = async (patch: Partial<Record<Key, boolean>>) => {
    try {
      await updatePreferences({ notifications: patch });
    } catch {
      messagePopup.getState().error('Errore durante il salvataggio');
    }
  };

  const reset = () => {
    void persist({ ...fac });
  };

  return (
    <div className="flex flex-col gap-6">
      <SettingsCard
        title="Notifiche in-app"
        description="Avvisi mostrati nella dashboard. Personali al tuo account."
      >
        <ul className="flex flex-col divide-y divide-line">
          {ITEMS.map(({ key, label, description }) => (
            <li key={key}>
              <SwitchRow
                label={label}
                description={description}
                checked={current(key)}
                onChange={() => void persist({ [key]: !current(key) })}
                className="py-3"
              />
            </li>
          ))}
        </ul>
      </SettingsCard>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" leadingIcon={RotateCcw} onClick={reset}>
          Ripristina default
        </Button>
      </div>
    </div>
  );
}
