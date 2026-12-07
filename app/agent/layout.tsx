import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Agent workspace | SellerAI" },
  robots: { index: false, follow: false }
};

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return children;
}
