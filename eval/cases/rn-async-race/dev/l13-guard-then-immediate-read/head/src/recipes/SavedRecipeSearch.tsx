import React, { useRef, useState } from 'react';
import { FlatList, Text, TextInput } from 'react-native';
import { MMKV } from 'react-native-mmkv';
import { searchRecipeIds } from './recipeApi';

type Recipe = { id: string; title: string };

const storage = new MMKV();

async function readSaved(ids: string[]): Promise<Recipe[]> {
  return ids.flatMap((id) => {
    const saved = storage.getString('recipe.' + id);
    return saved ? [JSON.parse(saved) as Recipe] : [];
  });
}

export function SavedRecipeSearch() {
  const latest = useRef(0);
  const [recipes, setRecipes] = useState<Recipe[]>([]);

  const onChangeText = async (text: string) => {
    const requestId = ++latest.current;
    const ids = await searchRecipeIds(text);
    if (requestId !== latest.current) return;
    const saved = await readSaved(ids);
    setRecipes(saved);
  };

  return (
    <>
      <TextInput onChangeText={onChangeText} />
      <FlatList data={recipes} renderItem={({ item }) => <Text>{item.title}</Text>} />
    </>
  );
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
