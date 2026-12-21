"use client";

import { useEffect } from "react";
import { useTruckStore } from "@/lib/stores/truck.store";

/** `?beta=truck` turns the truck test on for this device, `?beta=off` turns it off. */
export function TruckBetaFlag() {
  useEffect(() => {
    const flag = new URLSearchParams(window.location.search).get("beta");
    if (flag === "truck") useTruckStore.getState().setBeta(true);
    else if (flag === "off") useTruckStore.getState().setBeta(false);
  }, []);
  return null;
}
