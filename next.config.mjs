/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["googleapis"],
  images: { remotePatterns: [{ protocol: "https", hostname: "**" }] },
};
export default nextConfig;
