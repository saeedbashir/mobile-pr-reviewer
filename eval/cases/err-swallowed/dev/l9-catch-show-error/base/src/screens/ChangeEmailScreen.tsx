import { useState } from "react";
import { Button, TextInput, View } from "react-native";

export function ChangeEmailScreen({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");

  return (
    <View>
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" />
      <Button title="Save" onPress={onDone} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
