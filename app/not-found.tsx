import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Page not found | SellerAI" }
};

export default function NotFound() {
  return (
    <main style={{ margin: "0 auto", maxWidth: 720, padding: "72px 24px" }}>
      <h1>Page not found</h1>
      <p>That page is not part of SellerAI.</p>
      <p><a href="/">Back to the seller start</a></p>
    </main>
  );
}
