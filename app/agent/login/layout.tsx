import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Agent sign-in | SellerAI" },
  robots: { index: false, follow: false }
};

export default function AgentLoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
