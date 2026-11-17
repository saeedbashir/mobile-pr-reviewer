import { useState } from "react";
import { Alert, Button, TextInput, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useMutation } from "@tanstack/react-query";
import { api } from "../api";

export function AddressScreen() {
  const navigation = useNavigation();
  const [address, setAddress] = useState("");
  const mutation = useMutation({
    mutationFn: api.saveAddress,
    onError: () => Alert.alert("Couldn't save the address. Try again."),
    onSuccess: () => navigation.goBack(),
  });

  return (
    <View>
      <TextInput value={address} onChangeText={setAddress} />
      <Button title="Save" onPress={() => mutation.mutate(address)} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
