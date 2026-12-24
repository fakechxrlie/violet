"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  cancelOrder as cancelOrderRequest,
  placeOrder as placeOrderRequest,
  type CancelOrderResult,
  type PlaceOrderResult,
} from "@/app/actions/orders";
import {
  currentAccount,
  renameAccount,
  signInWithPassword,
  signOutOfAccount,
  signUpWithPassword,
  type Account,
  type AuthInput,
  type AuthResult,
} from "@/lib/account";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { EditionId, LicenseId } from "@/lib/violet";

type AccountContextValue = {
  account: Account | null;
  ready: boolean;
  signUp: (input: AuthInput) => Promise<AuthResult>;
  signIn: (input: AuthInput) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  placeOrder: (input: { edition: EditionId; license: LicenseId }) => Promise<PlaceOrderResult>;
  cancelOrder: (reference: string) => Promise<CancelOrderResult>;
  refreshAccount: () => Promise<void>;
  updateName: (name: string) => Promise<void>;
};

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const supabase = supabaseBrowser();
    let active = true;

    const load = async () => {
      try {
        const next = await currentAccount(supabase);
        if (active) setAccount(next);
      } catch (error) {
        console.error("Could not load the account:", error);
      } finally {
        if (active) setReady(true);
      }
    };

    void load();

    const { data } = supabase.auth.onAuthStateChange(() => {
      // Deferred on purpose: calling Supabase inside this callback can deadlock.
      window.setTimeout(() => {
        if (active) void load();
      }, 0);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const refreshAccount = useCallback<AccountContextValue["refreshAccount"]>(async () => {
    try {
      const next = await currentAccount(supabaseBrowser());
      setAccount(next);
    } catch (error) {
      console.error("Could not load the account:", error);
    }
  }, []);

  // Paddle checkout fires checkout.completed when the payment is submitted.
  // The order webhook may take a moment to move the order to processing and
  // then paid, so refresh the account a few times after that event.
  useEffect(() => {
    const timers: number[] = [];
    const handlePaddleEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string }>).detail;
      if (detail?.name !== "checkout.completed") return;

      for (const delay of [1000, 3000, 7000]) {
        timers.push(window.setTimeout(() => void refreshAccount(), delay));
      }
    };

    window.addEventListener("violet:paddle-event", handlePaddleEvent);
    return () => {
      window.removeEventListener("violet:paddle-event", handlePaddleEvent);
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [refreshAccount]);

  const signUp = useCallback<AccountContextValue["signUp"]>(async (input) => {
    const result = await signUpWithPassword(supabaseBrowser(), input);
    if (result.ok) setAccount(result.account);
    return result;
  }, []);

  const signIn = useCallback<AccountContextValue["signIn"]>(async (input) => {
    const result = await signInWithPassword(supabaseBrowser(), input);
    if (result.ok) setAccount(result.account);
    return result;
  }, []);

  const signOut = useCallback<AccountContextValue["signOut"]>(async () => {
    await signOutOfAccount(supabaseBrowser());
    setAccount(null);
  }, []);

  const placeOrder = useCallback<AccountContextValue["placeOrder"]>(async ({ edition, license }) => {
    const result = await placeOrderRequest({ edition, license });

    if (result.ok) {
      setAccount((previous) =>
        previous ? { ...previous, orders: [result.order, ...previous.orders] } : previous,
      );
    }

    return result;
  }, []);

  const cancelOrder = useCallback<AccountContextValue["cancelOrder"]>(async (reference) => {
    const result = await cancelOrderRequest(reference);

    if (result.ok) {
      setAccount((previous) =>
        previous
          ? {
              ...previous,
              orders: previous.orders.map((order) =>
                order.id === result.order.id ? result.order : order,
              ),
            }
          : previous,
      );
    }

    return result;
  }, []);

  const updateName = useCallback<AccountContextValue["updateName"]>(async (name) => {
    const user = await renameAccount(supabaseBrowser(), name);
    if (!user) return;

    setAccount((previous) => (previous ? { ...previous, name: String(user.user_metadata?.full_name ?? "") } : previous));
  }, []);

  const value = useMemo<AccountContextValue>(
    () => ({ account, ready, signUp, signIn, signOut, placeOrder, cancelOrder, refreshAccount, updateName }),
    [account, ready, signUp, signIn, signOut, placeOrder, cancelOrder, refreshAccount, updateName],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error("useAccount must be used inside AccountProvider.");
  return context;
}
