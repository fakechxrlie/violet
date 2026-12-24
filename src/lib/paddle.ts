"use client";

import { initializePaddle, type Paddle } from "@paddle/paddle-js";

// Cash App and PayPal are handled by staff in the VIOLET Discord.
export const DISCORD_PAY_URL = "https://discord.gg/GqyQQXkEwr";

let paddlePromise: Promise<Paddle | null> | null = null;

export function paddleConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN);
}

// Paddle.js can only start once per page. Reuse the same promise so every
// payment button opens the same overlay checkout.
export function loadPaddle(): Promise<Paddle | null> {
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  if (!token) return Promise.resolve(null);

  if (!paddlePromise) {
    const environment = process.env.NEXT_PUBLIC_PADDLE_ENV === "production" ? "production" : "sandbox";

    paddlePromise = initializePaddle({
      token,
      environment,
      eventCallback: (event) => {
        if (event.name === "checkout.completed") {
          window.dispatchEvent(new CustomEvent("violet:paddle-event", { detail: { name: event.name } }));
        }
        if (event.name === "checkout.error" || event.name === "checkout.payment.error") {
          console.error("Paddle checkout error:", event.code, event.detail);
        }
      },
    })
      .then((instance) => instance ?? null)
      .catch((error: unknown) => {
        console.error("Could not start Paddle:", error);
        paddlePromise = null;
        return null;
      });
  }

  return paddlePromise;
}
