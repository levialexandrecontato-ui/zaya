import type { Database as Official } from "./database.types";
export type { Json } from "./database.types";

// All tables/columns/functions come from the official project CLI output.
// PostgreSQL text arguments accept NULL, but the CLI types don't express it.
// This RPC explicitly accepts NULL to disable/clear notification recipients.
type SettingsRpc = Official["public"]["Functions"]["admin_notification_settings"];
type CheckoutRpc = Official["public"]["Functions"]["checkout_command"];
type Functions = Omit<Official["public"]["Functions"], "admin_notification_settings" | "checkout_command"> & {
  checkout_command: Omit<CheckoutRpc, "Args"> & {
    Args: Omit<CheckoutRpc["Args"], "p_token"> & { p_token: string | null };
  };
  admin_notification_settings: Omit<SettingsRpc, "Args"> & {
    Args: Omit<SettingsRpc["Args"], "p_phone_1" | "p_phone_2"> & {
      p_phone_1: string | null;
      p_phone_2?: string | null;
    };
  };
};
export type Database = Omit<Official, "public"> & {
  public: Omit<Official["public"], "Functions"> & { Functions: Functions };
};
