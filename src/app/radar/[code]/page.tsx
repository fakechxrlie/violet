import type { Metadata } from "next";
import { RadarRoom } from "@/components/radar-room";

type RadarPageProps = {
  params: Promise<{ code: string }>;
};

export async function generateMetadata({ params }: RadarPageProps): Promise<Metadata> {
  const { code } = await params;
  const room = code.toLowerCase();

  return {
    title: "Live Radar — VIOLET",
    description: `Live radar room ${room}. Player positions from a VIOLET session.`,
    robots: { index: false, follow: false },
  };
}

export default async function RadarPage({ params }: RadarPageProps) {
  const { code } = await params;
  return <RadarRoom code={code} />;
}
