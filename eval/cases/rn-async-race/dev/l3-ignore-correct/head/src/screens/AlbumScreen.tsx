import { useEffect, useState } from "react";
import { api } from "../api";

export function AlbumScreen({ albumId }: { albumId: string }) {
  const [photos, setPhotos] = useState<string[]>([]);
  useEffect(() => {
    let ignore = false;
    api.photos(albumId).then((p) => {
      if (!ignore) setPhotos(p);
    });
    return () => {
      ignore = true;
    };
  }, [albumId]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
