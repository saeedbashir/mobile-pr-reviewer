import { useEffect, useRef, useState } from "react";
import { api } from "../api";

export function WeatherScreen({ city }: { city: string }) {
  const [report, setReport] = useState<unknown>(null);
  const latest = useRef(0);
  useEffect(() => {
    const id = ++latest.current;
    api.weather(city).then((r) => {
      if (id === latest.current) setReport(r);
    });
  }, [city]);
  return null;
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
