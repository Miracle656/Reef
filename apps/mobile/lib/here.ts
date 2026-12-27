import { useCallback, useEffect, useRef } from "react";
import { useNavigation } from "expo-router";

/** Whether the screen something was asked for on has been left since: a passkey prompt would open over whatever is there by now, and in the wallet a prompt means money. */
export function useLeft(): () => boolean {
  const navigation = useNavigation();
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return useCallback(() => gone.current || !navigation.isFocused(), [navigation]);
}
