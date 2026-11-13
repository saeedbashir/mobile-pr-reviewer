import { useEffect } from "react";
import { player } from "../player";

export function Player() {
  useEffect(() => {
    const a = player.on("ended", onEnded);
    const b = player.on("error", onError);
    return () => {
      a.off();
      b.off();
    };
  }, []);
  return null;
}

function onEnded() {}
function onError() {}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
