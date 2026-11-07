import type { MetadataRoute } from 'next';

/** Lets browsers install Tiles as a home-screen / desktop app (see public/sw.js for offline play). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tiles',
    short_name: 'Tiles',
    description: 'The classic crossword tile game against a computer opponent. Works offline.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f3efe6',
    theme_color: '#f3efe6',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
