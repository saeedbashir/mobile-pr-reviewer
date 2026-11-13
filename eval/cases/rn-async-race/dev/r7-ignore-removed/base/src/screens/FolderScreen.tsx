import { useEffect, useState } from "react";
import { api } from "../api";

export function FolderScreen({ folderId }: { folderId: string }) {
  const [files, setFiles] = useState<string[]>([]);
  useEffect(() => {
    let ignore = false;
    api.files(folderId).then((f) => {
      if (!ignore) setFiles(f);
    });
    return () => {
      ignore = true;
    };
  }, [folderId]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
