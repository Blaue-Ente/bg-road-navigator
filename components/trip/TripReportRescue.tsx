"use client";

import { useEffect } from "react";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import { rescueRecording } from "@/lib/trip/save-report";

/** Saves the report of a trip whose page went away before its end. */
export function TripReportRescue() {
  useEffect(() => {
    if (!useTripSessionStore.getState().active) rescueRecording(Date.now());
  }, []);
  return null;
}
