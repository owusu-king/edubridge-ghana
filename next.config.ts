import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The camera reads the QR code on student cards, on this site only (TAP-02).
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  typedRoutes: true,
  // Server actions receive spreadsheets (imports, up to 2 MB with their parsed rows) and student documents
  // (up to 5 MB; each file's type and size are checked again on the server).
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  serverExternalPackages: ["pg", "@react-pdf/renderer"],
  // Campuses, Plan and the Audit log left Settings for their own pages (2026-12-02). Links already sent (invoice
  // emails) and Paystack's return address for paying an invoice still work; the query string is kept.
  async redirects() {
    return ["plan", "campuses", "audit"].map((page) => ({
      source: `/s/:school/settings/${page}/:rest*`,
      destination: `/s/:school/${page}/:rest*`,
      permanent: true,
    }));
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must be re-checked on every visit so fixes reach devices at once.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
