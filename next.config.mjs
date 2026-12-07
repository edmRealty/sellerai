/** @type {import('next').NextConfig} */
const securityHeaders = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), usb=()" }
];
const noIndex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

const nextConfig = {
    output: 'standalone',
    reactStrictMode: true,
    typescript: {
        // !! WARN !!
        // Dangerously allow production builds to successfully complete even if
        // your project has type errors.
        // ignoreBuildErrors: true, 
    },
    async redirects() {
        return [
            { source: "/privacy", destination: "https://housingpa.com/privacy-policy", permanent: false },
            { source: "/terms", destination: "https://housingpa.com/terms", permanent: false }
        ];
    },
    async rewrites() {
        return {
            beforeFiles: [
                { source: "/fair-housing", destination: "/legal/fair-housing.html" },
                { source: "/dmca", destination: "/legal/dmca.html" }
            ]
        };
    },
    async headers() {
        return [
            { source: "/:path*", headers: securityHeaders },
            { source: "/agent", headers: noIndex },
            { source: "/agent/:path*", headers: noIndex },
            { source: "/dashboard", headers: noIndex },
            { source: "/dashboard/:path*", headers: noIndex },
            { source: "/consumer-notice", headers: noIndex },
            { source: "/consumer-notice/:path*", headers: noIndex },
            { source: "/api/:path*", headers: noIndex }
        ];
    }
};

export default nextConfig;
