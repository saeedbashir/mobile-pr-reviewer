import { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { api } from "../api";
import { showError } from "../ui/errors";

export function ChangeEmailScreen({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");

  const onSave = () => {
    api.updateEmail(email).then(onDone).catch(showError);
  };

  return (
    <View>
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" />
      <Button title="Save" onPress={onSave} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
