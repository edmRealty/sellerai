import "./globals.css";

const googleAnalyticsId = "G-K0ZSN5QT8S";

export const metadata = {
  metadataBase: new URL("https://seller.housingpa.com"),
  title: {
    default: "What property would you like to sell? | SellerAI",
    template: "%s | SellerAI"
  },
  description: "List your property step by step with Benny Hen, Associate Broker, and Quinn & Wilson, Inc. REALTORS®.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "What property would you like to sell? | SellerAI",
    description: "A step-by-step, broker-supported property listing workflow with Quinn & Wilson, Inc. REALTORS®.",
    url: "https://seller.housingpa.com/",
    siteName: "SellerAI by Housing Pro Assets",
    type: "website",
    images: [{ url: "/images/og-sellerai.png", width: 1200, height: 630, alt: "SellerAI" }]
  },
  twitter: {
    card: "summary_large_image",
    title: "SellerAI",
    description: "AI-assisted seller workflows from Housing Pro Assets.",
    images: ["/images/og-sellerai.png"]
  },
  icons: {
    icon: [
      { url: "/icon.png", type: "image/png" },
      { url: "/favicon.png", sizes: "32x32", type: "image/png" }
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }]
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script async src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`} />
        <script
          dangerouslySetInnerHTML={{
            __html: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('consent','default',{analytics_storage:(function(){try{return localStorage.getItem('sa_cookie_consent')}catch(e){return null}})()==='granted'?'granted':'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
gtag('config', '${googleAnalyticsId}');
(function(){var s=document.createElement('script');s.src='/legal/cookie-notice.js';s.defer=true;document.head.appendChild(s)})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
