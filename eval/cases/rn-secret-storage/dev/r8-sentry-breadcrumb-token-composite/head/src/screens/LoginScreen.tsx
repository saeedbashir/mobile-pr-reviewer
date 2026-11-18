import { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { useLogin } from "../auth/useLogin";
import { strings } from "../shared/strings";

export function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { pending, submit } = useLogin();
  return (
    <View>
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <TextInput value={password} onChangeText={setPassword} secureTextEntry />
      <Button title={pending ? strings.signingIn : strings.signIn} disabled={pending} onPress={() => submit(email, password)} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
