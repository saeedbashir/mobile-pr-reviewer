import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export function ListFilters({ listId }: { listId: string }) {
  const [filters, setFilters] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(`filters.${listId}`).then((saved) => {
      setFilters(saved ? JSON.parse(saved) : []);
    });
  }, [listId]);

  return <Text>{filters.join(', ')}</Text>;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
