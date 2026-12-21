"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useAccount } from "@/components/account-provider";
import { ChromePinwheel, Icon, Pinwheel, RotorStudy, Wordmark } from "@/components/brand";
import { TEST_ACCOUNT } from "@/lib/account";
import {
  BUILD_PRODUCTS,
  formatBuildDate,
  listRecentUpdates,
  type BuildProductId,
  type BuildUpdate,
} from "@/lib/builds";
import { supabaseBrowser } from "@/lib/supabase/client";
import { displayValue, editions, licenses, pitch, publicUrl, violet, type EditionId, type LicenseId } from "@/lib/violet";

type CheckoutStep = "configure" | "auth" | "signin";

const checkoutCopy: Record<CheckoutStep, { heading: string; description: string }> = {
  configure: {
    heading: "Get VIOLET",
    description: "Choose a game and access length to continue.",
  },
  auth: {
    heading: "Create account",
    description: "An account is required to buy VIOLET. Your license and orders are tied to it.",
  },
  signin: {
    heading: "Welcome back",
    description: "Sign in with the account that holds your VIOLET license.",
  },
};

type AuthMode = "auth" | "signin";
type AuthPurpose = "checkout" | "account";

const accountCopy: Record<AuthMode, { heading: string; description: string }> = {
  auth: {
    heading: "Create account",
    description: "Create a VIOLET account to manage your orders and licenses.",
  },
  signin: {
    heading: "Welcome back",
    description: "Sign in to your VIOLET account.",
  },
};

const views = [
  { id: "overview", number: "01", label: "Overview" },
  { id: "features", number: "02", label: "Features" },
  { id: "pricing", number: "03", label: "Pricing" },
  { id: "faq", number: "04", label: "FAQ" },
  { id: "updates", number: "05", label: "Updates" },
] as const;

type View = (typeof views)[number]["id"];

const principles = [
  {
    icon: "shield",
    name: "Aim Assist and Aimbot.",
    description: "Aim Assist amplifies your aim and helps your shot stay on point while looking legit. Traditional aimbots are included too if you prefer those instead.",
  },
  {
    icon: "control",
    name: "ESP and Web Radar.",
    description: "ESP draws players, health and distance, and scales with range. Web Radar shows the same match on this site in a room link you can open on another screen.",
  },
  {
    icon: "speed",
    name: "Configs.",
    description: "Save your settings to a config, and share it with a short code.",
  },
] as const;

const downloadUrl = publicUrl(violet.downloadUrl);
const hasCheckout = licenses.some((license) =>
  editions.some((edition) => publicUrl(license.checkoutUrl[edition.id])),
);

function SectionLabel({ number, children }: { number: string; children: ReactNode }) {
  return (
    <div className="section-label">
      <span className="section-index" aria-hidden="true">{number}</span>
      <span className="section-rule" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

function PanelIntro({
  number,
  label,
  title,
  accent,
  children,
}: {
  number: string;
  label: string;
  title: string;
  accent: string;
  children: ReactNode;
}) {
  return (
    <div className="panel-intro">
      <SectionLabel number={number}>{label}</SectionLabel>
      <h2>{title}<br /><span>{accent}</span></h2>
      <p className="panel-copy">{children}</p>
    </div>
  );
}

function EditionOptions({
  name,
  selected,
  onSelect,
}: {
  name: string;
  selected: EditionId;
  onSelect: (id: EditionId) => void;
}) {
  return (
    <fieldset className="edition-options">
      <legend className="sr-only">Choose a game</legend>
      {editions.map((edition) => (
        <label className="edition-option" key={edition.id}>
          <input
            className="sr-only"
            type="radio"
            name={name}
            value={edition.id}
            checked={edition.id === selected}
            onChange={() => onSelect(edition.id)}
          />
          <span className="plan-radio" aria-hidden="true" />
          <span className="edition-description">
            <strong>{edition.name}</strong>
            <span>{edition.summary}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function DurationOptions({
  name,
  edition,
  selected,
  onSelect,
}: {
  name: string;
  edition: EditionId;
  selected: LicenseId;
  onSelect: (id: LicenseId) => void;
}) {
  return (
    <fieldset className="license-options">
      <legend className="sr-only">Choose an access length</legend>
      {licenses.map((license) => (
        <label className="plan-row" key={license.id}>
          <input
            className="sr-only"
            type="radio"
            name={name}
            value={license.id}
            checked={license.id === selected}
            onChange={() => onSelect(license.id)}
          />
          <span className="plan-radio" aria-hidden="true" />
          <span className="plan-description">
            <strong>{license.name}</strong>
            <span>{license.summary}</span>
          </span>
          <span className="plan-price">{license.price[edition]}</span>
        </label>
      ))}
    </fieldset>
  );
}

function FAQ() {
  const questions: { question: string; answer: ReactNode }[] = [
    { question: "What is VIOLET?", answer: "VIOLET is a software client for CS2 and Deadlock. It adds aim assist, ESP, auto parry, a web radar and config sharing." },
    {
      question: "Which access length should I choose?",
      answer: "For one game, 1 week is $5, 2 weeks is $8 and 1 month is $14. Both games together are $7, $12 and $20.",
    },
    {
      question: "How do I buy VIOLET?",
      answer: hasCheckout
        ? "Pick your game and access length, then select Continue to checkout. You need an account so your license and orders stay tied to you."
        : "You can compare games and access lengths in Pricing now. Purchases will be available once checkout is connected.",
    },
    {
      question: "Where can I download VIOLET?",
      answer: downloadUrl
        ? <>Visit the <a className="inline-link" href={downloadUrl}>VIOLET download page</a> for access.</>
        : "The download isn’t available on this site yet. The download link will appear here when it’s ready.",
    },
  ];

  return (
    <div className="faq-list">
      {questions.map(({ question, answer }, index) => (
        <details className="faq-item" name="violet-faq" key={question} open={index === 0 || undefined}>
          <summary>
            <span className="faq-number" aria-hidden="true">0{index + 1}</span>
            <span>{question}</span>
            <span className="faq-toggle" aria-hidden="true" />
          </summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  );
}

function UpdateHistory() {
  const [updates, setUpdates] = useState<Record<BuildProductId, BuildUpdate[] | null>>({
    cs2: null,
    deadlock: null,
  });

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const supabase = supabaseBrowser();
        const entries = await Promise.all(
          BUILD_PRODUCTS.map(async (game) => [game.id, await listRecentUpdates(supabase, game.product, 5)] as const),
        );
        if (!active) return;
        const next: Record<BuildProductId, BuildUpdate[]> = { cs2: [], deadlock: [] };
        for (const [id, rows] of entries) next[id] = rows;
        setUpdates(next);
      } catch {
        if (!active) return;
        setUpdates({ cs2: [], deadlock: [] });
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="updates-grid">
      {BUILD_PRODUCTS.map((game) => {
        const rows = updates[game.id];

        return (
          <div className="updates-column" key={game.id}>
            <div className="console-label">
              <span>{game.label}</span>
              <span>LAST 5 UPDATES</span>
            </div>
            {rows === null ? (
              <p className="updates-empty" role="status">Loading updates…</p>
            ) : rows.length === 0 ? (
              <p className="updates-empty">No {game.label} updates yet.</p>
            ) : (
              <ol className="update-list">
                {rows.map((row, index) => (
                  <li className="update-item" key={`${row.product}-${row.version}-${row.created_at}`}>
                    <div className="update-head">
                      <span className="update-number" aria-hidden="true">0{index + 1}</span>
                      <strong className="update-version">{row.version}</strong>
                      <span className="update-date">{formatBuildDate(row.created_at)}</span>
                    </div>
                    <p className="update-notes">{row.notes || "No notes for this update."}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function VioletSite() {
  const [activeView, setActiveView] = useState<View>("overview");
  const [selectedEdition, setSelectedEdition] = useState<EditionId>("normal");
  const [selectedLicense, setSelectedLicense] = useState<LicenseId>(licenses[0].id);
  const [checkoutStep, setCheckoutStep] = useState<CheckoutStep>("configure");
  const [authPurpose, setAuthPurpose] = useState<AuthPurpose>("checkout");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authPending, setAuthPending] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const tabs = useRef<Partial<Record<View, HTMLButtonElement | null>>>({});
  const main = useRef<HTMLElement>(null);
  const checkout = useRef<HTMLDialogElement>(null);
  const checkoutTitle = useRef<HTMLHeadingElement>(null);
  const { account, ready, signIn, signUp, placeOrder } = useAccount();
  const router = useRouter();
  const edition = editions.find(({ id }) => id === selectedEdition) ?? editions[0];
  const license = licenses.find(({ id }) => id === selectedLicense) ?? licenses[0];
  const checkoutUrl = publicUrl(license.checkoutUrl[edition.id]);

  function openCheckout() {
    setAuthPurpose("checkout");
    setCheckoutStep("configure");
    setAuthError(null);
    setOrderError(null);
    checkout.current?.showModal();
    checkoutTitle.current?.focus();
  }

  function openAccountAuth(step: AuthMode) {
    setAuthPurpose("account");
    setCheckoutStep(step);
    setAuthError(null);
    setOrderError(null);
    checkout.current?.showModal();
    checkoutTitle.current?.focus();
  }

  function goToStep(step: CheckoutStep) {
    setCheckoutStep(step);
    requestAnimationFrame(() => checkoutTitle.current?.focus({ preventScroll: true }));
  }

  // Payment is not connected yet, so the order is recorded as awaiting payment.
  async function completeOrder() {
    const result = await placeOrder({ edition: edition.id, license: license.id });

    if (!result.ok) {
      if (result.needsAuth) {
        goToStep("auth");
        return;
      }

      setOrderError(result.error);
      return;
    }

    // Close the dialog first so the portal never opens behind it.
    checkout.current?.close();

    if (checkoutUrl) {
      window.location.assign(checkoutUrl);
      return;
    }

    router.push("/dashboard");
  }

  async function handlePurchase() {
    if (!ready) return;

    setAuthError(null);
    setOrderError(null);

    if (!account) {
      goToStep("auth");
      return;
    }

    await completeOrder();
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authPending) return;

    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    const mode: AuthMode = checkoutStep === "signin" ? "signin" : "auth";

    if (mode === "auth" && String(data.get("confirm") ?? "") !== password) {
      setAuthError("Those passwords don’t match.");
      return;
    }

    setAuthPending(true);
    setAuthError(null);

    const result =
      mode === "auth"
        ? await signUp({ email, password, name: String(data.get("name") ?? "") })
        : await signIn({ email, password });

    setAuthPending(false);

    if (!result.ok) {
      setAuthError(result.error);
      return;
    }

    if (authPurpose === "account") {
      checkout.current?.close();
      return;
    }

    await completeOrder();
  }

  function selectView(view: View, focusPanel = false) {
    setActiveView(view);
    main.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    if (focusPanel) {
      requestAnimationFrame(() => document.getElementById(`panel-${view}`)?.focus({ preventScroll: true }));
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number;

    switch (event.key) {
      case "ArrowLeft":
        nextIndex = (index + views.length - 1) % views.length;
        break;
      case "ArrowRight":
        nextIndex = (index + 1) % views.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = views.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const { id } = views[nextIndex];
    selectView(id);
    tabs.current[id]?.focus();
  }

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="masthead">
        <div className="masthead-inner frame">
          <button className="brand-lockup" type="button" onClick={() => selectView("overview", true)} aria-label="VIOLET home">
            <ChromePinwheel className="brand-icon" />
            <span>VIOLET</span>
          </button>
          <span className="masthead-edition">INDEPENDENT SOFTWARE</span>
          <div className="masthead-account">
            {account ? (
              <Link className="dashboard-button" href="/dashboard" aria-label="Open dashboard">
                <Icon name="grid" />
                <span>Dashboard</span>
              </Link>
            ) : (
              <button
                className="dashboard-button"
                type="button"
                aria-haspopup="dialog"
                aria-label="Sign in or create an account"
                onClick={() => openAccountAuth("signin")}
              >
                <Icon name="user" />
                <span>Sign in</span>
              </button>
            )}
            <span className="masthead-status"><span className="status-light" aria-hidden="true" /> SYSTEM ONLINE</span>
          </div>
        </div>
      </header>

      <nav className="dock" aria-label="Product navigation">
        <div className="dock-inner frame">
          <div className="dock-tabs" role="tablist" aria-label="VIOLET sections">
            {views.map(({ id, number, label }, index) => (
              <button
                key={id}
                className="dock-tab"
                id={`tab-${id}`}
                ref={(node) => { tabs.current[id] = node; }}
                type="button"
                role="tab"
                aria-controls={`panel-${id}`}
                aria-selected={activeView === id}
                tabIndex={activeView === id ? 0 : -1}
                onClick={() => selectView(id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                <span className="dock-number" aria-hidden="true">{number} <span>/</span></span>
                <span className="dock-label">{label}</span>
              </button>
            ))}
          </div>
          <button className="dock-action" type="button" aria-haspopup="dialog" onClick={openCheckout}>
            <span className="dock-number" aria-hidden="true">ACCESS <span>/</span></span>
            <span className="dock-label">Get Violet</span>
            <Icon name="up-right" />
          </button>
        </div>
      </nav>

      <main className="stage" id="main-content" ref={main} tabIndex={-1}>
        <section
          className="stage-panel overview frame"
          id="panel-overview"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="tab-overview"
          hidden={activeView !== "overview"}
        >
          <div className="overview-copy">
            <div className="hero-content">
              <SectionLabel number="01">PRODUCT OVERVIEW</SectionLabel>
              <Wordmark />
              <p className="hero-pitch">{pitch}</p>
              <div className="hero-actions flex flex-wrap items-center">
                <button className="action-button" type="button" aria-haspopup="dialog" onClick={openCheckout}>
                  Get Violet <Icon name="up-right" />
                </button>
                <button className="text-button" type="button" onClick={() => selectView("features", true)}>
                  Explore features <Icon name="right" />
                </button>
              </div>
            </div>
            <dl className="hero-specs">
              <div><dt>Release build</dt><dd>{displayValue(violet.version, "TBA")}</dd></div>
              <div><dt>Distribution</dt><dd>Licensed software</dd></div>
            </dl>
          </div>
          <RotorStudy />
        </section>

        <section
          className="stage-panel inner-panel frame"
          id="panel-features"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="tab-features"
          hidden={activeView !== "features"}
        >
          <PanelIntro number="02" label="FEATURES" title="What VIOLET" accent="does.">
            One client for CS2 and Deadlock. These are the main parts of it.
          </PanelIntro>
          <ol className="principles-list">
            {principles.map((principle, index) => (
              <li className="principle" key={principle.name}>
                <span className="principle-number" aria-hidden="true">0{index + 1}</span>
                <div>
                  <h3>{principle.name}</h3>
                  <p>{principle.description}</p>
                </div>
                <span className="principle-instrument"><Icon name={principle.icon} /></span>
              </li>
            ))}
          </ol>
        </section>

        <section
          className="stage-panel inner-panel frame"
          id="panel-pricing"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="tab-pricing"
          hidden={activeView !== "pricing"}
        >
          <PanelIntro number="03" label="LICENSING" title="Pick your" accent="license.">
            Choose CS2, Deadlock or both, then pick the access length that fits.
          </PanelIntro>
          <div className="pricing-console">
            <div className="console-label"><span>GAME</span><span>03 OPTIONS</span></div>
            <EditionOptions name="pricing-edition" selected={selectedEdition} onSelect={setSelectedEdition} />
            <div className="console-label duration-label"><span>ACCESS LENGTH</span><span>03 OPTIONS</span></div>
            <DurationOptions name="pricing-license" edition={selectedEdition} selected={selectedLicense} onSelect={setSelectedLicense} />
            <button className="action-button pricing-action" type="button" aria-haspopup="dialog" onClick={openCheckout}>
              Get Violet <Icon name="up-right" />
            </button>
          </div>
        </section>

        <section
          className="stage-panel inner-panel frame"
          id="panel-faq"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="tab-faq"
          hidden={activeView !== "faq"}
        >
          <PanelIntro number="04" label="FAQ" title="Common" accent="questions.">
            Short answers about the license, checkout and download.
          </PanelIntro>
          <FAQ />
        </section>

        <section
          className="stage-panel inner-panel frame"
          id="panel-updates"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="tab-updates"
          hidden={activeView !== "updates"}
        >
          <PanelIntro number="05" label="UPDATE HISTORY" title="Latest" accent="updates.">
            The last five builds for CS2 and Deadlock, with the version and notes for each update.
          </PanelIntro>
          <UpdateHistory />
        </section>
      </main>

      <dialog
        className="checkout-dialog"
        id="violet-checkout"
        ref={checkout}
        aria-labelledby="checkout-title"
        aria-describedby="checkout-description"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
          if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
            event.currentTarget.close();
          }
        }}
      >
        <div className="checkout-body">
          <div className="checkout-top flex items-center justify-between">
            <span className="checkout-kicker flex items-center">
              <Pinwheel />
              {checkoutStep === "configure"
                ? "LICENSE ACCESS"
                : authPurpose === "account"
                  ? "ACCOUNT ACCESS"
                  : "ACCOUNT REQUIRED"}
            </span>
            <button className="close-button" type="button" aria-label="Close checkout" onClick={() => checkout.current?.close()}>
              <Icon name="close" />
            </button>
          </div>
          <h2 id="checkout-title" ref={checkoutTitle} tabIndex={-1}>
            {(authPurpose === "account" && checkoutStep !== "configure"
              ? accountCopy[checkoutStep]
              : checkoutCopy[checkoutStep]
            ).heading}
            <span>.</span>
          </h2>
          <p id="checkout-description" className="checkout-description">
            {(authPurpose === "account" && checkoutStep !== "configure"
              ? accountCopy[checkoutStep]
              : checkoutCopy[checkoutStep]
            ).description}
          </p>

          {checkoutStep === "configure" && (
            <>
              <div className="console-label"><span>GAME</span><span>{edition.name.toUpperCase()}</span></div>
              <EditionOptions name="checkout-edition" selected={selectedEdition} onSelect={setSelectedEdition} />
              <div className="console-label duration-label"><span>ACCESS LENGTH</span><span>03 OPTIONS</span></div>
              <DurationOptions name="checkout-license" edition={selectedEdition} selected={selectedLicense} onSelect={setSelectedLicense} />
              <button className="action-button checkout-action" type="button" onClick={handlePurchase}>
                Continue to checkout <Icon name="up-right" />
              </button>
              {orderError ? (
                <p className="auth-error" role="alert">{orderError}</p>
              ) : (
                <p className="checkout-note" role="status">
                  {account ? `Signed in as ${account.email}.` : "You’ll create an account before payment."}
                </p>
              )}
              {downloadUrl && (
                <a className="text-button checkout-download" href={downloadUrl}>VIOLET downloads <Icon name="download" /></a>
              )}
            </>
          )}

          {(checkoutStep === "auth" || checkoutStep === "signin") && (
            <form className="auth-form" onSubmit={handleAuthSubmit} noValidate>
              {checkoutStep === "auth" && (
                <div className="field">
                  <label className="field-label" htmlFor="checkout-name">
                    Name <span className="field-optional">optional</span>
                  </label>
                  <input id="checkout-name" name="name" type="text" autoComplete="name" maxLength={60} placeholder="Alex Rivera" />
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor="checkout-email">Email</label>
                <input
                  id="checkout-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  placeholder="you@domain.com"
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="checkout-password">Password</label>
                <input
                  id="checkout-password"
                  name="password"
                  type="password"
                  autoComplete={checkoutStep === "auth" ? "new-password" : "current-password"}
                  minLength={8}
                  required
                  placeholder="At least 8 characters"
                />
              </div>
              {checkoutStep === "auth" && (
                <div className="field">
                  <label className="field-label" htmlFor="checkout-confirm">Confirm password</label>
                  <input
                    id="checkout-confirm"
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    placeholder="Repeat your password"
                  />
                </div>
              )}
              {(authError || orderError) && (
                <p className="auth-error" role="alert">{authError ?? orderError}</p>
              )}
              <button className="action-button auth-submit" type="submit" disabled={authPending}>
                {authPending
                  ? "Please wait"
                  : authPurpose === "account"
                    ? checkoutStep === "auth"
                      ? "Create account"
                      : "Sign in"
                    : checkoutStep === "auth"
                      ? "Create account & continue"
                      : "Sign in & continue"}
                <Icon name={authPurpose === "account" ? "right" : "up-right"} />
              </button>
              <button
                className="text-button auth-switch"
                type="button"
                onClick={() => {
                  setAuthError(null);
                  goToStep(checkoutStep === "auth" ? "signin" : "auth");
                }}
              >
                {checkoutStep === "auth" ? "Already have an account? Sign in" : "Need an account? Create one"}
                <Icon name="right" />
              </button>
              {checkoutStep === "signin" && (
                <p className="auth-hint">Test account: {TEST_ACCOUNT.email} · {TEST_ACCOUNT.password}</p>
              )}
              {authPurpose === "checkout" && (
                <button className="checkout-back" type="button" onClick={() => goToStep("configure")}>
                  Back to license options
                </button>
              )}
            </form>
          )}

        </div>
      </dialog>
    </div>
  );
}
