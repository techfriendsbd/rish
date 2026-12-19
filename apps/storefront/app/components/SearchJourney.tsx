"use client";

import { useEffect } from "react";
import { traceJourney } from "./journey";

export function SearchJourney() {
  useEffect(() => { traceJourney("search"); }, []);
  return null;
}
