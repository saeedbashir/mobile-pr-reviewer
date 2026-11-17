import { useState } from "react";
import { Button, TextInput, View } from "react-native";

export function AddressScreen() {
  const [address, setAddress] = useState("");

  return (
    <View>
      <TextInput value={address} onChangeText={setAddress} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
