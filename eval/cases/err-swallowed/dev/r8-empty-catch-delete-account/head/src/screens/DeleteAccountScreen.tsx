import { Button, Text, View } from "react-native";
import { api } from "../api";
import { useAuth } from "../auth";

export function DeleteAccountScreen() {
  const { clearSession } = useAuth();

  const onConfirm = async () => {
    try {
      await api.deleteAccount();
    } catch (e) {}
    clearSession();
  };

  return (
    <View>
      <Text>Deleting your account removes all your data.</Text>
      <Button title="Delete account" onPress={onConfirm} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
