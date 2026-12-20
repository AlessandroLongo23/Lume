import { useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gutter, space, useTheme } from '@/theme';
import { Text } from './kit';

/**
 * A tab or stack page: the large title scrolls with the content (no fixed
 * header bar), the background is the app shell tone, and pull-to-refresh is
 * built in when `onRefresh` is passed.
 */
export function Screen({
  title,
  subtitle,
  headerRight,
  children,
  onRefresh,
  footer,
  topInset = true,
  ...rest
}: ScrollViewProps & {
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  onRefresh?: () => Promise<void>;
  footer?: ReactNode;
  topInset?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: (topInset ? insets.top : 0) + space[4],
          paddingHorizontal: gutter,
          paddingBottom: footer ? space[6] : insets.bottom + space[10],
          gap: space[6],
        }}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.textMuted}
              onRefresh={async () => {
                setRefreshing(true);
                await onRefresh();
                setRefreshing(false);
              }}
            />
          ) : undefined
        }
        {...rest}
      >
        {(title || headerRight) && (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space[3] }}>
            <View style={{ flex: 1, gap: space[1] }}>
              {!!title && <Text variant="headline" accessibilityRole="header">{title}</Text>}
              {!!subtitle && <Text variant="body" tone="secondary">{subtitle}</Text>}
            </View>
            {headerRight}
          </View>
        )}
        {children}
      </ScrollView>
      {/* Page-coloured bar behind the status bar: content scrolls under it, never under the clock. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: topInset ? insets.top : 0, backgroundColor: colors.bg }} />
      {footer && (
        <View
          style={{
            paddingHorizontal: gutter,
            paddingTop: space[3],
            paddingBottom: insets.bottom + space[3],
            backgroundColor: colors.bg,
            borderTopWidth: 1,
            borderTopColor: colors.line,
          }}
        >
          {footer}
        </View>
      )}
    </View>
  );
}
