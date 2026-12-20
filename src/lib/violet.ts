const placeholderPrefix = "[PLACEHOLDER:";

export const violet = {
  pitch: "Software built for safety, control, and performance.",
  version: "[PLACEHOLDER: VIOLET release/build version]",
  downloadUrl: "[PLACEHOLDER: VIOLET download or customer portal URL]",
} as const;

export type EditionId = "normal" | "pro";

type Edition = {
  id: EditionId;
  name: string;
  summary: string;
};

export const editions: readonly Edition[] = [
  {
    id: "normal",
    name: "CS2",
    summary: "Counter-Strike 2",
  },
  {
    id: "pro",
    name: "Deadlock",
    summary: "Valve’s Deadlock",
  },
];

export type LicenseId = "3-days" | "7-days" | "1-month";

type License = {
  id: LicenseId;
  name: string;
  summary: string;
  price: string;
  checkoutUrl: Record<EditionId, string>;
};

export const licenses: readonly License[] = [
  {
    id: "3-days",
    name: "3 days",
    summary: "Short-term access.",
    price: "$5",
    checkoutUrl: {
      normal: "[PLACEHOLDER: CS2 3-day hosted checkout URL]",
      pro: "[PLACEHOLDER: Deadlock 3-day hosted checkout URL]",
    },
  },
  {
    id: "7-days",
    name: "7 days",
    summary: "A full week of access.",
    price: "$10",
    checkoutUrl: {
      normal: "[PLACEHOLDER: CS2 7-day hosted checkout URL]",
      pro: "[PLACEHOLDER: Deadlock 7-day hosted checkout URL]",
    },
  },
  {
    id: "1-month",
    name: "1 month",
    summary: "Extended access.",
    price: "$25",
    checkoutUrl: {
      normal: "[PLACEHOLDER: CS2 1-month hosted checkout URL]",
      pro: "[PLACEHOLDER: Deadlock 1-month hosted checkout URL]",
    },
  },
];

export function displayValue(value: string, fallback: string) {
  const trimmed = value.trim();
  return trimmed && !trimmed.startsWith(placeholderPrefix) ? trimmed : fallback;
}

// These fields are public links, never API keys or other provider credentials.
export function publicUrl(value: string) {
  try {
    const url = new URL(displayValue(value, ""));
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export const pitch = displayValue(
  violet.pitch,
  "Software built for safety, control, and performance.",
);
