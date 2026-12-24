"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, Pinwheel } from "@/components/brand";
import { DISCORD_PAY_URL, loadPaddle } from "@/lib/paddle";
import { paddlePriceId } from "@/lib/violet";
import type { Order } from "@/lib/account";

type Method = "card" | "crypto";

export function PaymentDialog({
  order,
  email,
  onClose,
}: {
  order: Order;
  email: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<Method | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    void loadPaddle();
    return () => {
      if (node.open) node.close();
    };
  }, []);

  async function openCheckout(method: Method) {
    if (pending) return;
    setError(null);

    const priceId = paddlePriceId(order.edition, order.license);
    if (!priceId) {
      setError("This order has no Paddle price. Contact support on Discord.");
      return;
    }

    setPending(method);
    const paddle = await loadPaddle();
    if (!paddle) {
      setPending(null);
      setError("Paddle checkout is not configured yet. Try again later.");
      return;
    }

    try {
      paddle.Checkout.open({
        items: [{ priceId, quantity: 1 }],
        customer: { email },
        customData: {
          order_reference: order.id,
          edition: order.edition,
          license: order.license,
        },
        settings: {
          displayMode: "overlay",
          theme: "dark",
          variant: "one-page",
          locale: "en",
          // Paddle Billing has no crypto method. Keep checkout on card until a crypto provider is added.
          allowedPaymentMethods: ["card"],
        },
      });
      setPending(null);
      // Close this modal as soon as Paddle checkout opens.
      dialog.current?.close();
      onClose();
    } catch (cause) {
      console.error("Could not open Paddle checkout:", cause);
      setPending(null);
      setError("Could not open checkout. Try again in a moment.");
    }
  }

  return (
    <dialog
      ref={dialog}
      className="payment-dialog"
      aria-labelledby={`pay-title-${order.id}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
          event.currentTarget.close();
          onClose();
        }
      }}
    >
      <div className="payment-body">
        <div className="checkout-top flex items-center justify-between">
          <span className="checkout-kicker flex items-center">
            <Pinwheel />
            PAY ORDER
          </span>
          <button className="close-button" type="button" aria-label="Close payment options" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <h2 id={`pay-title-${order.id}`}>Pay<span>.</span></h2>
        <p className="payment-summary">
          <strong>{order.editionName} · {order.licenseName}</strong>
          <span>{order.price} · {order.id}</span>
        </p>

        <div className="payment-methods">
          <button
            className="payment-method"
            type="button"
            onClick={() => void openCheckout("card")}
            disabled={pending !== null}
          >
            <span>{pending === "card" ? "Opening checkout…" : "Card payment"}</span>
            <Icon name="up-right" />
          </button>
          <button
            className="payment-method"
            type="button"
            onClick={() => void openCheckout("crypto")}
            disabled={pending !== null}
          >
            <span>{pending === "crypto" ? "Opening checkout…" : "Crypto payment"}</span>
            <Icon name="up-right" />
          </button>
        </div>

        <div className="payment-divider"><span>Pay in Discord</span></div>

        <div className="payment-discord">
          <a className="payment-method" href={DISCORD_PAY_URL} target="_blank" rel="noopener noreferrer">
            <span>Cash App</span>
            <Icon name="up-right" />
          </a>
          <a className="payment-method" href={DISCORD_PAY_URL} target="_blank" rel="noopener noreferrer">
            <span>PayPal</span>
            <Icon name="up-right" />
          </a>
        </div>

        {error && <p className="order-error" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
