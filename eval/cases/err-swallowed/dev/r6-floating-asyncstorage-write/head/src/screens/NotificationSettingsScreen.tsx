import { useState } from "react";
import { Button, Switch, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation } from "@react-navigation/native";

export function NotificationSettingsScreen() {
  const navigation = useNavigation();
  const [push, setPush] = useState(true);
  const [email, setEmail] = useState(false);

  const onSave = () => {
    AsyncStorage.setItem("notificationPrefs", JSON.stringify({ push, email }));
    navigation.navigate("Settings", { saved: true });
  };

  return (
    <View>
      <Switch value={push} onValueChange={setPush} />
      <Switch value={email} onValueChange={setEmail} />
      <Button title="Save" onPress={onSave} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
