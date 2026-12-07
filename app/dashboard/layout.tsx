import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Seller dashboard | SellerAI" },
  robots: { index: false, follow: false }
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
