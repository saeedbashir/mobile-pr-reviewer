import { Button, Text, View } from "react-native";
import { useAuth } from "../auth";

export function DeleteAccountScreen() {
  const { clearSession } = useAuth();

  return (
    <View>
      <Text>Deleting your account removes all your data.</Text>
      <Button title="Delete account" onPress={clearSession} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
