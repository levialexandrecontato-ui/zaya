"use client";

import { createContext, useContext, type ReactNode } from "react";
import { validDate } from "@/lib/commerce/validation";
import { useStoredPartyDate } from "@/lib/browser-storage";

const PartyDateContext = createContext<{ chosenDate: string; chooseDate: (date: string) => void } | null>(null);

export function PartyDateProvider({ children }: { children: ReactNode }) {
  const [chosenDate,setChosenDate] = useStoredPartyDate();
  function chooseDate(date: string) { if (validDate(date)) setChosenDate(date); }
  return <PartyDateContext.Provider value={{ chosenDate, chooseDate }}>{children}</PartyDateContext.Provider>;
}

export function usePartyDate() {
  const context = useContext(PartyDateContext);
  if (!context) throw new Error("DateSelector requires PartyDateProvider.");
  return context;
}
