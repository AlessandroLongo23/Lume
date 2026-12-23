'use client';

import { useEffect, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, CreditCard, LogOut, User, Lightbulb, PanelLeftClose, PanelLeftOpen, Repeat, Bug } from 'lucide-react';
import { NextStep, NextStepProvider } from 'nextstepjs';
import { adminRoutes, adminSettingsRoute, adminActivityRoute } from '@/lib/const/data';
import { useSidebarCollapseContext, useSidebarForceExpanded } from '@/lib/components/shell/sidebarContext';
import { useSidebarCollapse } from '@/lib/components/shell/useSidebarCollapse';
import { Breadcrumbs } from '@/lib/components/shell/Breadcrumbs';
import { useAdminBreadcrumbs } from '@/lib/components/shell/useAdminBreadcrumbs';
import { StoreInitializer } from '@/lib/components/admin/StoreInitializer';
import { TrialWarningBanner } from '@/lib/components/admin/TrialWarningBanner';
import { OnboardingProgressBanner } from '@/lib/components/admin/OnboardingProgressBanner';
import { ImpersonationBanner, useIsImpersonating } from '@/lib/components/admin/ImpersonationBanner';
import { SalonSwitcher } from '@/lib/components/admin/SalonSwitcher';
import { SubscriptionCTA } from '@/lib/components/admin/SubscriptionCTA';
import { ThemeToggle } from '@/lib/components/shared/ui/theme/ThemeToggle';
import { FullscreenToggle } from '@/lib/components/shared/ui/FullscreenToggle';
import { AppShell } from '@/lib/components/shell/AppShell';
import { Sidebar, type SidebarNavGroup } from '@/lib/components/shell/Sidebar';
import { TopBar } from '@/lib/components/shell/TopBar';
import { SidebarUserCard, type UserCardMenuItem } from '@/lib/components/shell/SidebarUserCard';
import { CommandMenu, useCommandMenuController } from '@/lib/components/shell/CommandMenu';
import type { CommandAction } from '@/lib/components/shell/commandMenu/types';
import { clearRecents } from '@/lib/components/shell/commandMenu/recents';
import { CommandMenuTrigger } from '@/lib/components/shell/CommandMenuTrigger';
import { NotificationBell } from '@/lib/components/shell/NotificationBell';
import { bugReportLabel, sidebarToggleLabel } from '@/lib/components/shell/keyboardShortcuts';
import { requestFeedbackReport } from '@/lib/components/shell/FeedbackReporter';
import { TourCard } from '@/lib/components/admin/tutorials/TourCard';
import { TourBridge } from '@/lib/components/admin/tutorials/TourBridge';
import { lumeTours } from '@/lib/tutorials/tours';
import { DURATION } from '@/lib/const/motion';
import { useTourQueueStore } from '@/lib/stores/tourQueue';
import { useSubscriptionStore } from '@/lib/stores/subscription';
import { usePreferencesStore } from '@/lib/stores/preferences';
import { useWorkspaceStore } from '@/lib/stores/workspace';
import { useAppearanceSync } from '@/lib/hooks/useAppearanceSync';
import { useViewsHydration } from '@/lib/hooks/useViewsHydration';
import { isOwner, normalizeProfileRole } from '@/lib/auth/roles';
import { supabase } from '@/lib/supabase/client';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';

function LumeLogoBlock() {
  const { collapsed } = useSidebarCollapseContext();
  const forceExpanded = useSidebarForceExpanded();
  const effectiveCollapsed = forceExpanded ? false : collapsed;
  return (
    <div className="flex items-center justify-start min-w-0 overflow-hidden">
      <span className="flex items-center justify-center w-10 h-10 shrink-0">
        <Lightbulb className="size-5 text-[var(--lume-accent)]" strokeWidth={2.25} />
      </span>
      <AnimatePresence initial={false}>
        {!effectiveCollapsed && (
          <motion.span
            key="lume-text"
            initial={{ opacity: 0, width: 0, marginLeft: 0 }}
            animate={{ opacity: 1, width: 'auto', marginLeft: 6 }}
            exit={{ opacity: 0, width: 0, marginLeft: 0 }}
            transition={{ duration: DURATION.base, ease: 'easeOut' }}
            className="whitespace-nowrap text-lg font-semibold tracking-tight text-[var(--lume-text)]"
          >
            Lume<span className="text-[var(--lume-accent)]">.</span>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isExpired = useSubscriptionStore((s) => s.isExpired);
  const isLoaded = useSubscriptionStore((s) => s.isLoaded);
  const isLoading = useSubscriptionStore((s) => s.isLoading);
  const firstName = useSubscriptionStore((s) => s.firstName);
  const lastName = useSubscriptionStore((s) => s.lastName);
  const email = useSubscriptionStore((s) => s.email);
  const role = useSubscriptionStore((s) => s.role);
  const isAdmin = useSubscriptionStore((s) => s.isAdmin);
  const avatarUrl = usePreferencesStore((s) => s.avatarUrl);
  const isImpersonating = useIsImpersonating();
  const businessContextsCount = useWorkspaceStore((s) => s.businessContexts.length);

  const controller = useCommandMenuController();
  const { collapsed: sidebarCollapsed, toggle: toggleSidebar } = useSidebarCollapse();
  useAppearanceSync();
  useViewsHydration();

  useEffect(() => {
    if (isAdmin) return;
    // Only redirect once we've confirmed an expired state from a successful
    // /api/subscription call. Otherwise a transient API failure right after
    // signup/onboarding would bounce the owner to /admin/subscribe.
    if (isLoaded && !isLoading && isExpired && pathname !== '/admin/subscribe') {
      router.replace('/admin/subscribe');
    }
  }, [isAdmin, isLoaded, isLoading, isExpired, pathname, router]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        clearRecents();
        messagePopup.getState().show(
          'Per proteggere i tuoi dati, la sessione è scaduta. Effettua di nuovo l\'accesso.',
          'info',
          8000,
          'Bentornato!'
        );
        router.replace('/login');
      }
    });
    return () => subscription.unsubscribe();
  }, [router]);

  const navGroups = useMemo<SidebarNavGroup[]>(
    () =>
      adminRoutes.map((group) => ({
        title: group.title,
        items: group.routes.map((r) => ({
          name: r.name,
          url: `/admin/${r.url}`,
          icon: r.icon,
          dataTour: `nav-${r.url}`,
        })),
      })),
    []
  );

  const commandRole = useMemo(() => normalizeProfileRole({ role }), [role]);

  const commandExtraActions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'toggle-sidebar',
        label: sidebarCollapsed ? 'Espandi barra laterale' : 'Comprimi barra laterale',
        icon: sidebarCollapsed ? PanelLeftOpen : PanelLeftClose,
        kbd: sidebarToggleLabel(),
        perform: () => toggleSidebar(),
      },
      {
        id: 'report-problem',
        label: 'Segnala un problema',
        icon: Bug,
        kbd: bugReportLabel(),
        perform: () => requestFeedbackReport({ afterMenuClose: true }),
      },
    ],
    [sidebarCollapsed, toggleSidebar],
  );

  const displayName = [firstName, lastName].filter(Boolean).join(' ') || email;
  const roleLabel = role === 'owner' ? 'Titolare' : role === 'admin' ? 'Super admin' : 'Operatore';
  const initials = [firstName, lastName]
    .filter(Boolean)
    .map((n) => n.charAt(0).toUpperCase())
    .join('');

  const userMenuItems = useMemo<UserCardMenuItem[]>(() => {
    const items: UserCardMenuItem[] = [
      { type: 'link', label: 'Profilo', href: '/admin/impostazioni', icon: User },
    ];
    if (isOwner(role)) {
      items.push({
        type: 'link',
        label: 'Fatturazione e abbonamento',
        href: '/admin/subscribe',
        icon: CreditCard,
      });
    }
    if (businessContextsCount > 1) {
      items.push({
        type: 'link',
        label: 'Cambia salone',
        href: '/select-salon',
        icon: Repeat,
      });
    }
    items.push({
      type: 'button',
      label: 'Segnala un problema',
      icon: Bug,
      onClick: () => requestFeedbackReport({ afterMenuClose: true }),
    });
    items.push({
      type: 'button',
      label: 'Esci',
      loadingLabel: 'Uscendo…',
      icon: LogOut,
      danger: true,
      onClick: async () => {
        try {
          await fetch('/auth/logout', { method: 'POST' });
        } finally {
          clearRecents();
          window.location.href = '/';
        }
      },
    });
    return items;
  }, [role, businessContextsCount]);

  const sidebar = (
    <Sidebar
      identity={
        <div className="flex flex-col gap-2">
          <LumeLogoBlock />
          <SalonSwitcher />
        </div>
      }
      navGroups={navGroups}
      pinnedLinks={[
        {
          name: adminActivityRoute.name,
          url: `/admin/${adminActivityRoute.url}`,
          icon: adminActivityRoute.icon,
        },
        {
          name: adminSettingsRoute.name,
          url: `/admin/${adminSettingsRoute.url}`,
          icon: adminSettingsRoute.icon,
        },
      ]}
      userCard={
        <SidebarUserCard
          name={displayName}
          role={roleLabel}
          avatarInitials={initials}
          avatarUrl={avatarUrl}
          menuItems={userMenuItems}
        />
      }
    />
  );

  const breadcrumbItems = useAdminBreadcrumbs(pathname);

  const topBar = (
    <TopBar
      leftCluster={<Breadcrumbs items={breadcrumbItems} />}
      rightCluster={
        <>
          {isOwner(role) && <SubscriptionCTA />}
          <CommandMenuTrigger onOpen={controller.onOpen} />
          <NotificationBell />
          <ThemeToggle />
          <FullscreenToggle />
        </>
      }
    />
  );

  return (
    <NextStepProvider>
      <NextStep
        steps={lumeTours}
        cardComponent={TourCard}
        cardTransition={{ duration: DURATION.slow, ease: 'easeInOut' }}
        // The actual finish handling (chain advance / abort / endRoute) runs in
        // TourBridge, under the provider where startNextStep is available.
        onComplete={(name) => useTourQueueStore.getState().notifyFinished(name, 'complete')}
        onSkip={(_step, name) => useTourQueueStore.getState().notifyFinished(name, 'skip')}
      >
        <TourBridge />
        {/* Outside AppShell on purpose: AppShell keys its page content by
            pathname to replay the enter animation, and a remount there would
            refetch every store and resubscribe every realtime channel on
            each navigation. */}
        <StoreInitializer />
        <AppShell
          impersonationBanner={isImpersonating ? <ImpersonationBanner /> : null}
          sidebar={sidebar}
          topBar={topBar}
        >
          {isLoading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="size-6 animate-spin text-[var(--lume-text-muted)]" />
            </div>
          ) : (
            <>
              <OnboardingProgressBanner />
              <TrialWarningBanner />
              {children}
            </>
          )}
          <CommandMenu
            open={controller.open}
            onClose={controller.onClose}
            role={commandRole}
            extraActions={commandExtraActions}
          />
        </AppShell>
      </NextStep>
    </NextStepProvider>
  );
}
