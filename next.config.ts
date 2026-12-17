import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // 90 : photos lues par le moteur vidéo de l'admin (src/motion/from-product.ts) ; 75 : valeur par défaut du site
    qualities: [75, 90],
    remotePatterns: [
      { protocol: 'https', hostname: '**.unsplash.com' },
      { protocol: 'https', hostname: '**.alicdn.com' },
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: '**.aliexpress.com' },
      { protocol: 'https', hostname: '**.1688.com' },
      { protocol: 'http', hostname: '**' },
      { protocol: 'https', hostname: '**' },
    ],
  },
};

export default nextConfig;
