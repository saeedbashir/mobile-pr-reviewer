import React, { useEffect, useState } from 'react';
import { TextInput } from 'react-native';
import { MMKV } from 'react-native-mmkv';

const storage = new MMKV();

async function readDraft(noteId: string): Promise<string> {
  return storage.getString(`draft.${noteId}`) ?? '';
}

export function NoteEditor({ noteId }: { noteId: string }) {
  const [draft, setDraft] = useState('');

  useEffect(() => {
    readDraft(noteId).then(setDraft);
  }, [noteId]);

  return <TextInput value={draft} onChangeText={setDraft} multiline />;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
