import { useCallback, useState } from 'react';
import { setStatusBarStyle } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { interpolate, Extrapolation, useAnimatedReaction, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '@/theme';

/**
 * Status bar for screens that open on a photo (Home's salon cover, item
 * pages). While the photo is under the status bar the icons are light; as it
 * scrolls away a backdrop in the page colour fades in behind the status bar
 * (over the last 48px) and the icons switch back to the theme's style.
 * Focus-based, because tabs stay mounted.
 *
 * Returns the animated style for the backdrop view the screen renders at the
 * top (absolute, full width, height = top inset).
 */
export function usePhotoStatusBar(active: boolean, scrollY: SharedValue<number>, photoBottom: number) {
  const { dark } = useTheme();
  const [overPhoto, setOverPhoto] = useState(true);
  const themed = dark ? 'light' : 'dark';

  useAnimatedReaction(
    () => scrollY.value < photoBottom - 24,
    (now, before) => {
      if (now !== before) scheduleOnRN(setOverPhoto, now);
    },
    [photoBottom],
  );

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(active && overPhoto ? 'light' : themed, true);
      return () => setStatusBarStyle(themed, true);
    }, [active, overPhoto, themed]),
  );

  return useAnimatedStyle(() => ({
    opacity: active ? interpolate(scrollY.value, [photoBottom - 48, photoBottom], [0, 1], Extrapolation.CLAMP) : 1,
  }));
}
