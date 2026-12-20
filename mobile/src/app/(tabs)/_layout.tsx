import { Tabs } from 'expo-router/js-tabs';
import { PlatformPressable } from 'expo-router/react-navigation';
import { CalendarDays, House, Store, UserRound } from 'lucide-react-native';
import { fonts, useTheme } from '@/theme';

/**
 * Four tabs. Per the One-Selected rule the active tab is full-strength text,
 * not indigo: indigo is kept for the one action on each screen.
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.line, borderTopWidth: 1, elevation: 0 },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: colors.bg },
        // No Android ripple: it spills past the tab; the icon's weight change is the feedback.
        tabBarButton: (props) => <PlatformPressable {...props} pressColor="transparent" />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color, focused }) => <House color={color} size={22} strokeWidth={focused ? 2.1 : 1.75} /> }} />
      <Tabs.Screen
        name="appuntamenti"
        options={{ title: 'Appuntamenti', tabBarIcon: ({ color, focused }) => <CalendarDays color={color} size={22} strokeWidth={focused ? 2.1 : 1.75} /> }}
      />
      <Tabs.Screen name="listino" options={{ title: 'Listino', tabBarIcon: ({ color, focused }) => <Store color={color} size={22} strokeWidth={focused ? 2.1 : 1.75} /> }} />
      <Tabs.Screen name="profilo" options={{ title: 'Profilo', tabBarIcon: ({ color, focused }) => <UserRound color={color} size={22} strokeWidth={focused ? 2.1 : 1.75} /> }} />
    </Tabs>
  );
}
