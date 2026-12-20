import { useCallback } from 'react';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

type Option = { label: string; onPress: () => void; destructive?: boolean };

/** The platform's own picker: an action sheet on iOS, a dialog on Android. */
export function useActionSheet() {
  return useCallback((options: Option[], title?: string) => {
    if (Platform.OS === 'ios') {
      const labels = [...options.map((o) => o.label), 'Annulla'];
      ActionSheetIOS.showActionSheetWithOptions(
        { options: labels, cancelButtonIndex: labels.length - 1, title, destructiveButtonIndex: options.findIndex((o) => o.destructive) },
        (i) => options[i]?.onPress(),
      );
    } else {
      Alert.alert(title ?? '', undefined, [...options.map((o) => ({ text: o.label, onPress: o.onPress })), { text: 'Annulla', style: 'cancel' }]);
    }
  }, []);
}
