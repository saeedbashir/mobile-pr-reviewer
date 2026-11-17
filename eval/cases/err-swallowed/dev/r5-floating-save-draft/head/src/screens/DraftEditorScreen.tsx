import { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { api } from "../api";

export function DraftEditorScreen({ draftId }: { draftId: string }) {
  const navigation = useNavigation();
  const [text, setText] = useState("");

  const onDone = () => {
    api.saveDraft({ id: draftId, text });
    navigation.goBack();
  };

  return (
    <View>
      <TextInput value={text} onChangeText={setText} multiline />
      <Button title="Done" onPress={onDone} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
