import { Button, View } from "react-native";
import auth from "@react-native-firebase/auth";
import { useNavigation } from "@react-navigation/native";
import { strings } from "../shared/strings";

export function AccountMenuScreen() {
  const navigation = useNavigation();

  const onSignOut = () => {
    auth().signOut();
    navigation.reset({ index: 0, routes: [{ name: "Login" }] });
  };

  return (
    <View>
      <Button title={strings.settings} onPress={() => navigation.navigate("Settings")} />
      <Button title={strings.signOut} onPress={onSignOut} />
    </View>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
