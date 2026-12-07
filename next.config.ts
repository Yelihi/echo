import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/grammar/:path*", destination: "/home", permanent: false },
      { source: "/grammar-sessions/:path*", destination: "/home", permanent: false },
    ];
  },
};

export default nextConfig;
