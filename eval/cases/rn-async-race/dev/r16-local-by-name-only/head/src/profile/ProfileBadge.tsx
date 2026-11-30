import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { getCachedProfile, type Profile } from './profileRepository';

export function ProfileBadge({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    getCachedProfile(userId).then(setProfile);
  }, [userId]);

  return <Text>{profile?.displayName ?? '…'}</Text>;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
