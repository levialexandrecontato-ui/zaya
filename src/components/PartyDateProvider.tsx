"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

const PartyDateContext = createContext<{ chosenDate: string; chooseDate: (date: string) => void } | null>(null);

export function PartyDateProvider({ children }: { children: ReactNode }) {
  const [chosenDate, chooseDate] = useState("");
  return <PartyDateContext.Provider value={{ chosenDate, chooseDate }}>{children}</PartyDateContext.Provider>;
}

export function usePartyDate() {
  const context = useContext(PartyDateContext);
  if (!context) throw new Error("DateSelector requires PartyDateProvider.");
  return context;
}
