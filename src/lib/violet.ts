const placeholderPrefix = "[PLACEHOLDER:";

export const violet = {
  pitch: "Software built for safety, control, and performance.",
  version: "[PLACEHOLDER: VIOLET release/build version]",
  downloadUrl: "[PLACEHOLDER: VIOLET download or customer portal URL]",
} as const;

export type EditionId = "normal" | "pro" | "both";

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
  {
    id: "both",
    name: "Both",
    summary: "CS2 and Deadlock",
  },
];

export type LicenseId = "1-week" | "2-weeks" | "1-month";

type License = {
  id: LicenseId;
  name: string;
  summary: string;
  price: Record<EditionId, string>;
  checkoutUrl: Record<EditionId, string>;
};

export const licenses: readonly License[] = [
  {
    id: "1-week",
    name: "1 week",
    summary: "Seven days of access.",
    price: { normal: "$5", pro: "$5", both: "$7" },
    checkoutUrl: {
      normal: "[PLACEHOLDER: CS2 1-week hosted checkout URL]",
      pro: "[PLACEHOLDER: Deadlock 1-week hosted checkout URL]",
      both: "[PLACEHOLDER: both games 1-week hosted checkout URL]",
    },
  },
  {
    id: "2-weeks",
    name: "2 weeks",
    summary: "Fourteen days of access.",
    price: { normal: "$8", pro: "$8", both: "$12" },
    checkoutUrl: {
      normal: "[PLACEHOLDER: CS2 2-week hosted checkout URL]",
      pro: "[PLACEHOLDER: Deadlock 2-week hosted checkout URL]",
      both: "[PLACEHOLDER: both games 2-week hosted checkout URL]",
    },
  },
  {
    id: "1-month",
    name: "1 month",
    summary: "Thirty days of access.",
    price: { normal: "$14", pro: "$14", both: "$20" },
    checkoutUrl: {
      normal: "[PLACEHOLDER: CS2 1-month hosted checkout URL]",
      pro: "[PLACEHOLDER: Deadlock 1-month hosted checkout URL]",
      both: "[PLACEHOLDER: both games 1-month hosted checkout URL]",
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
