
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permitir acceso desde la red local durante desarrollo
  allowedDevOrigins: ["192.168.1.3","10.31.54.235", "192.168.1.17", "192.168.1.17", "10.105.129.18", "192.168.1.239"],

  // Configuración de Next.js
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  experimental: {
    serverActions: {
      bodySizeLimit: '6mb',
    },
  },

  // Configuración de Tailwind con Turbopack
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
