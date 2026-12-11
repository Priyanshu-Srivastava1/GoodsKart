import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The admin console lives under /admin (http://localhost:3001/admin) so nobody mistakes it for the
  // driver/supplier website, which runs on http://localhost:3000 with phone-number sign-in.
  basePath: '/admin',
  // "/admin" has no page: send it to the dashboard before rendering (a page-level redirect() trips
  // Cache Components' instant validation in dev). A bare "/" on this port also goes to /admin.
  async redirects() {
    return [
      { source: '/', destination: '/overview', permanent: false },
      { source: '/', destination: '/admin', permanent: false, basePath: false },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
