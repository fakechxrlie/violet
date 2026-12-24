"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useAccount } from "@/components/account-provider";
import { ChromePinwheel, Icon } from "@/components/brand";
import { BuildsPanel } from "@/components/builds-panel";
import type { CancelOrderResult } from "@/app/actions/orders";
import { PaymentDialog } from "@/components/payment-dialog";
import { formatDate, formatRemaining, isOrderPayable, orderRemaining, orderStatusLabel, type Order } from "@/lib/account";

const baseSections = [
  { id: "orders", number: "01", label: "Orders" },
  { id: "settings", number: "02", label: "Settings" },
] as const;

const ownerSection = { id: "builds", number: "03", label: "Builds" } as const;

type Section = (typeof baseSections)[number]["id"] | typeof ownerSection.id;

function DashboardMasthead() {
  return (
    <header className="masthead">
      <div className="masthead-inner frame">
        <Link className="brand-lockup" href="/" aria-label="VIOLET home">
          <ChromePinwheel className="brand-icon" />
          <span>VIOLET</span>
        </Link>
        <span className="masthead-edition">CUSTOMER PORTAL</span>
        <div className="masthead-account">
          <span className="masthead-status"><span className="status-light" aria-hidden="true" /> SYSTEM ONLINE</span>
        </div>
      </div>
    </header>
  );
}

function OrderRow({
  order,
  email,
  now,
  onCancel,
}: {
  order: Order;
  email: string;
  now: number;
  onCancel: (reference: string) => Promise<CancelOrderResult>;
}) {
  const [open, setOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const payable = isOrderPayable(order, now);
  const remaining = orderRemaining(order, now);
  const label = orderStatusLabel(order, now);
  const badgeClass =
    order.status === "cancelled"
      ? " is-cancelled"
      : order.status === "processing"
        ? " is-processing"
        : order.status === "paid"
          ? " is-paid"
          : "";

  async function handleCancel() {
    if (pending) return;

    setPending(true);
    setError(null);
    const result = await onCancel(order.id);
    setPending(false);

    if (!result.ok) setError(result.error);
  }

  return (
    <li className="order-card" data-open={open ? "true" : "false"}>
      <button
        className="order-card-toggle"
        type="button"
        aria-expanded={open}
        aria-controls={`order-details-${order.id}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="order-card-top">
          <span className="order-ref">{order.id}</span>
          <span className="order-tags">
            <span className={`status-badge${badgeClass}`}>{label}</span>
            <span className="order-toggle-mark" aria-hidden="true" />
          </span>
        </span>
        <span className="order-title">{order.editionName} · {order.licenseName}</span>
        <span className="order-meta">
          <span className="order-price">{order.price}</span>
          <span>Placed {formatDate(order.createdAt)}</span>
          {payable && <span className="order-meta-timer">Expires in {formatRemaining(remaining)}</span>}
        </span>
      </button>

      <div className="order-details" id={`order-details-${order.id}`} hidden={!open}>
        <dl className="order-facts">
          <div>
            <dt>Game</dt>
            <dd>{order.editionName}</dd>
          </div>
          <div>
            <dt>License</dt>
            <dd>{order.licenseName}</dd>
          </div>
          <div>
            <dt>Price</dt>
            <dd>{order.price}</dd>
          </div>
          <div>
            <dt>Placed</dt>
            <dd>{formatDate(order.createdAt)}</dd>
          </div>
          {payable && (
            <div>
              <dt>Payment window</dt>
              <dd className="order-countdown">{formatRemaining(remaining)} left</dd>
            </div>
          )}
          {order.processingAt && (
            <div>
              <dt>Payment received</dt>
              <dd>{formatDate(order.processingAt)}</dd>
            </div>
          )}
          {order.paidAt && (
            <div>
              <dt>Paid</dt>
              <dd>{formatDate(order.paidAt)}</dd>
            </div>
          )}
          {order.status === "cancelled" && (
            <div>
              <dt>Cancelled</dt>
              <dd>{order.cancelledAt ? formatDate(order.cancelledAt) : "Payment window closed"}</dd>
            </div>
          )}
        </dl>

        {payable && (
          <div className="order-actions">
            <button className="order-action" type="button" onClick={() => setPayOpen(true)}>
              Pay now <Icon name="right" />
            </button>
            <button
              className="order-action order-action-quiet"
              type="button"
              onClick={handleCancel}
              disabled={pending}
            >
              {pending ? "Cancelling…" : "Cancel order"}
            </button>
          </div>
        )}

        {!payable && order.status === "payment_required" && (
          <p className="order-note" role="status">
            The payment window closed and this order is no longer payable.
          </p>
        )}

        {order.status === "processing" && (
          <p className="order-note order-note-processing" role="status">
            Payment received. Paddle is still processing it.
          </p>
        )}

        {order.status === "paid" && (
          <p className="order-note order-note-paid" role="status">
            Payment cleared.
          </p>
        )}

        {error && <p className="order-error" role="alert">{error}</p>}
      </div>

      {payOpen && (
        <PaymentDialog order={order} email={email} onClose={() => setPayOpen(false)} />
      )}
    </li>
  );
}

export function Dashboard() {
  const { account, ready, signOut, updateName, cancelOrder, refreshAccount } = useAccount();
  const router = useRouter();
  const [selectedSection, setSection] = useState<Section>("orders");
  const [saved, setSaved] = useState(false);
  const tabs = useRef<Partial<Record<Section, HTMLButtonElement | null>>>({});
  const isOwner = account?.role === "owner";
  const sections: readonly { id: Section; number: string; label: string }[] = isOwner
    ? [...baseSections, ownerSection]
    : baseSections;
  // Builds is owner-only; fall back to Orders if the account loses the role.
  const section: Section = !isOwner && selectedSection === "builds" ? "orders" : selectedSection;

  // One shared clock drives every countdown, and cancels an order as it runs out.
  const [now, setNow] = useState(() => Date.now());
  const cancelRequested = useRef<Set<string>>(new Set());
  const hasPayableOrders = account ? account.orders.some((order) => isOrderPayable(order, now)) : false;
  const hasProcessingOrders = account ? account.orders.some((order) => order.status === "processing") : false;

  useEffect(() => {
    if (!hasPayableOrders || section !== "orders") return;

    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasPayableOrders, section]);

  // Keep checking while Paddle finishes processing a payment.
  useEffect(() => {
    if (!hasProcessingOrders || section !== "orders") return;

    const timer = window.setInterval(() => void refreshAccount(), 5000);
    return () => window.clearInterval(timer);
  }, [hasProcessingOrders, section, refreshAccount]);

  useEffect(() => {
    if (!account) return;

    for (const order of account.orders) {
      if (order.status !== "payment_required" || isOrderPayable(order, now)) continue;
      if (cancelRequested.current.has(order.id)) continue;

      cancelRequested.current.add(order.id);
      void cancelOrder(order.id);
    }
  }, [account, now, cancelOrder]);

  function selectSection(next: Section, focusTab = false) {
    setSection(next);
    if (focusTab) tabs.current[next]?.focus();
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number;

    switch (event.key) {
      case "ArrowLeft":
        nextIndex = (index + sections.length - 1) % sections.length;
        break;
      case "ArrowRight":
        nextIndex = (index + 1) % sections.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = sections.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    selectSection(sections[nextIndex].id, true);
  }

  async function handleSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await updateName(String(new FormData(event.currentTarget).get("name") ?? ""));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2400);
  }

  async function handleSignOut() {
    await signOut();
    router.push("/");
  }

  return (
    <div className="site-shell dashboard-shell">
      <DashboardMasthead />
      <main className="stage" id="main-content">
        <div className="dashboard frame">
          {!ready && <p className="dashboard-loading" role="status">Loading account…</p>}

          {ready && !account && (
            <div className="no-account">
              <h1>No account<span>.</span></h1>
              <p>
                You’re not signed in. Go back to the home page, then use the Sign in button to sign in or create an
                account.
              </p>
              <Link className="action-button" href="/">
                Back to VIOLET <Icon name="right" />
              </Link>
            </div>
          )}

          {ready && account && (
            <>
              <div className="dashboard-head">
                <div className="section-label">
                  <span className="section-index" aria-hidden="true">00</span>
                  <span className="section-rule" aria-hidden="true" />
                  <span>ACCOUNT CONSOLE</span>
                </div>
                <h1>Dashboard<span>.</span></h1>
                <p className="dashboard-identity">
                  {account.name ? `${account.name} · ${account.email}` : account.email}
                </p>
              </div>

              <div className="dashboard-body">
                <div className="dashboard-rail" role="tablist" aria-label="Dashboard sections">
                  {sections.map(({ id, number, label }, index) => (
                    <button
                      key={id}
                      className="dashboard-tab"
                      id={`tab-${id}`}
                      ref={(node) => { tabs.current[id] = node; }}
                      type="button"
                      role="tab"
                      aria-controls={`panel-${id}`}
                      aria-selected={section === id}
                      tabIndex={section === id ? 0 : -1}
                      onClick={() => selectSection(id)}
                      onKeyDown={(event) => onTabKeyDown(event, index)}
                    >
                      <span className="dashboard-tab-number" aria-hidden="true">{number} /</span>
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <div className="dashboard-panels">
                  <section
                    className="dashboard-panel"
                    id="panel-orders"
                    role="tabpanel"
                    tabIndex={0}
                    aria-labelledby="tab-orders"
                    hidden={section !== "orders"}
                  >
                    <div className="panel-bar">
                      <span>Orders</span>
                      <span>{String(account.orders.length).padStart(2, "0")} TOTAL</span>
                    </div>

                    {account.orders.length === 0 ? (
                      <div className="empty-state">
                        <h3>No orders yet.</h3>
                        <p>Licenses you buy through checkout land here with their payment status.</p>
                        <Link className="text-button" href="/">
                          View pricing <Icon name="right" />
                        </Link>
                      </div>
                    ) : (
                      <ul className="order-list">
                        {account.orders.map((order) => (
                          <OrderRow key={order.id} order={order} email={account.email} now={now} onCancel={cancelOrder} />
                        ))}
                      </ul>
                    )}
                  </section>

                  <section
                    className="dashboard-panel"
                    id="panel-settings"
                    role="tabpanel"
                    tabIndex={0}
                    aria-labelledby="tab-settings"
                    hidden={section !== "settings"}
                  >
                    <div className="panel-bar">
                      <span>Settings</span>
                      <span>{account.name ? "NAMED ACCOUNT" : "UNNAMED ACCOUNT"}</span>
                    </div>

                    <form className="settings-form" onSubmit={handleSettings}>
                      <div className="field">
                        <label className="field-label" htmlFor="settings-name">
                          Display name <span className="field-optional">optional</span>
                        </label>
                        <input
                          id="settings-name"
                          name="name"
                          type="text"
                          autoComplete="name"
                          maxLength={60}
                          defaultValue={account.name}
                          placeholder="Alex Rivera"
                        />
                      </div>
                      <button className="action-button" type="submit">
                        Save changes <Icon name="check" />
                      </button>
                    </form>

                    <dl className="settings-list">
                      <div className="settings-row">
                        <dt>Email</dt>
                        <dd>{account.email}</dd>
                      </div>
                      <div className="settings-row">
                        <dt>Member since</dt>
                        <dd>{formatDate(account.createdAt)}</dd>
                      </div>
                      <div className="settings-row">
                        <dt>Account ID</dt>
                        <dd>{account.id}</dd>
                      </div>
                    </dl>

                    {saved && <p className="settings-saved" role="status">Settings saved.</p>}

                    <button className="sign-out-button" type="button" onClick={handleSignOut}>
                      Sign out
                    </button>

                    <p className="dashboard-note">
                      Your account and orders are stored with your account, so they follow you to any browser you sign
                      in from.
                    </p>
                  </section>

                  {isOwner && (
                    <section
                      className="dashboard-panel"
                      id="panel-builds"
                      role="tabpanel"
                      tabIndex={0}
                      aria-labelledby="tab-builds"
                      hidden={section !== "builds"}
                    >
                      <BuildsPanel />
                    </section>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
