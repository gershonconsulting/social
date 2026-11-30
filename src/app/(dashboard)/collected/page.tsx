// Collected (v4.88.0): did our collector read each company? See tracking-views.
import { CollectedView } from "@/components/tracking/tracking-views";

export const runtime = "edge";
export const dynamic = "force-dynamic";

export default function CollectedPage() {
  return <CollectedView />;
}
