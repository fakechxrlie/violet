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
  paddlePriceId: Record<EditionId, string>;
};

export const licenses: readonly License[] = [
  {
    id: "1-week",
    name: "1 week",
    summary: "Seven days of access.",
    price: { normal: "$5", pro: "$5", both: "$7" },
    paddlePriceId: {
      normal: "pri_01mad72ka69c69wk8j3vs3hd4q",
      pro: "pri_01mad72kkqnkgq8jx9j9ng54ew",
      both: "pri_01mad72kvmc4kdq0tyy1ffc6ja",
    },
  },
  {
    id: "2-weeks",
    name: "2 weeks",
    summary: "Fourteen days of access.",
    price: { normal: "$8", pro: "$8", both: "$12" },
    paddlePriceId: {
      normal: "pri_01mad72kbwg82e408xykkav0pf",
      pro: "pri_01mad72kneds96s40xf3xed3e4",
      both: "pri_01mad72kyfszmmqrmdnrjwexpn",
    },
  },
  {
    id: "1-month",
    name: "1 month",
    summary: "Thirty days of access.",
    price: { normal: "$14", pro: "$14", both: "$20" },
    paddlePriceId: {
      normal: "pri_01mad72kdk2c8kfjbtytm8rvna",
      pro: "pri_01mad72kq3qfzdp6xnhnc2dpet",
      both: "pri_01mad72m0332zk4hwfam2vme1h",
    },
  },
];

export function paddlePriceId(edition: EditionId, licenseId: LicenseId) {
  return licenses.find((license) => license.id === licenseId)?.paddlePriceId[edition] ?? null;
}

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
