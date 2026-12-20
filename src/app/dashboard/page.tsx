import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard";

export const metadata: Metadata = {
  title: "Dashboard — VIOLET",
  description: "Manage your VIOLET orders and account settings.",
};

export default function DashboardPage() {
  return <Dashboard />;
}
