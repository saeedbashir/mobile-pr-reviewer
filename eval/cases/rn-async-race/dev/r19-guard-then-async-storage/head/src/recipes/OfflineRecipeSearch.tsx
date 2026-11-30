import React, { useRef, useState } from 'react';
import { FlatList, Text, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { searchRecipeIds } from './recipeApi';

type Recipe = { id: string; title: string };

export function OfflineRecipeSearch() {
  const latest = useRef(0);
  const [recipes, setRecipes] = useState<Recipe[]>([]);

  const onChangeText = async (text: string) => {
    const requestId = ++latest.current;
    const ids = await searchRecipeIds(text);
    if (requestId !== latest.current) return;
    const rows = await AsyncStorage.multiGet(ids.map((id) => 'recipe.' + id));
    setRecipes(rows.flatMap(([, value]) => (value ? [JSON.parse(value)] : [])));
  };

  return (
    <>
      <TextInput onChangeText={onChangeText} />
      <FlatList data={recipes} renderItem={({ item }) => <Text>{item.title}</Text>} />
    </>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
