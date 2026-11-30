import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

type Trip = { id: string; title: string };

export function TripSummary({ tripId }: { tripId: string }) {
  const db = useSQLiteContext();
  const [trip, setTrip] = useState<Trip | null>(null);

  return <Text>{trip?.title ?? ''}</Text>;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
