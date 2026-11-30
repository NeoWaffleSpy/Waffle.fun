import type { ComponentType } from 'react';

/**
 * Single source of truth for every mini-project.
 *
 * To add a project: create `src/projects/<slug>/index.tsx` (default export a
 * component) and add ONE entry below. Routes, hub cards, prefetching and code
 * splitting all derive from this list.
 *
 * IMPORTANT: this file is part of the hub bundle. Never import project code
 * statically here; only reference it via `load: () => import(...)`.
 */
export interface ProjectMeta {
  /** URL segment: `#/<slug>`. Must match the folder name. */
  slug: string;
  title: string;
  description: string;
  tags: readonly string[];
  /** 3D projects pull the shared three/R3F vendor chunk and get a WebGL check. */
  is3D: boolean;
  /**
   * Procedural thumbnail: a CSS background (no image download) plus the
   * accessible description of what it depicts.
   */
  thumbnail: { background: string; alt: string };
  /** Lazy import. Also called on hover/focus to prefetch the chunk. */
  load: () => Promise<{ default: ComponentType }>;
}

export const projects: readonly ProjectMeta[] = [
  {
    slug: 'planet',
    title: 'Planet Forge',
    description:
      'Spin up a whole procedural world from a single seed. Every pixel is computed on your GPU.',
    tags: ['3D', 'shaders', 'procedural'],
    is3D: true,
    thumbnail: {
      background:
        // Planet with lit limb + atmosphere ring, a few stars, deep-space backdrop.
        'radial-gradient(circle at 50% 50%, #5fb878 0 6%, #2f8f5a 11%, #1f6fa6 19%, #0b2a55 27.5%, #7cc4ff 28.5%, rgba(124,196,255,.25) 30.5%, transparent 34%), radial-gradient(circle at 18% 22%, #fff 0 .4%, transparent .7%), radial-gradient(circle at 82% 30%, #fff 0 .3%, transparent .6%), radial-gradient(circle at 74% 80%, #cfe3ff 0 .35%, transparent .65%), radial-gradient(circle at 12% 78%, #fff 0 .3%, transparent .6%), linear-gradient(160deg, #070b1d, #1a1035)',
      alt: 'A small green and blue planet floating in dark space',
    },
    load: () => import('./planet'),
  },
  {
    slug: 'gravity-courier',
    title: 'Gravity Courier',
    description:
      'Slingshot cargo between the worlds of a procedural star system. New daily route, ghost replays, high scores.',
    tags: ['3D', 'game', 'physics', 'daily'],
    is3D: true,
    thumbnail: {
      // Star, two orbits, a planet and a dotted trajectory. Pure CSS.
      background:
        'radial-gradient(circle at 30% 55%, #fff4d0 0 3%, #ffc65a 5%, rgba(255,198,90,.25) 9%, transparent 14%), radial-gradient(circle at 74% 34%, #6fb2ff 0 3.4%, #1d4f8a 4.6%, transparent 5.2%), radial-gradient(ellipse 46% 40% at 30% 55%, transparent 98%, rgba(255,255,255,.18) 99%, transparent 100%), radial-gradient(ellipse 66% 58% at 30% 55%, transparent 98.5%, rgba(255,255,255,.14) 99.2%, transparent 100%), linear-gradient(160deg, #05060f, #120c2a)',
      alt: 'A yellow star with orbit rings and a small blue planet',
    },
    load: () => import('./gravity-courier'),
  },
  {
    slug: 'planet-eater',
    title: 'Planet Eater',
    description:
      'Walk a procedural planet in first person and mine it, pickaxe first, until nothing is left. Sell, upgrade, dig deeper.',
    tags: ['3D', 'first person', 'incremental'],
    is3D: true,
    thumbnail: {
      // A planet with a bite taken out of it. Pure CSS.
      background:
        'radial-gradient(circle at 63% 38%, #05060f 0 13%, transparent 13.5%), radial-gradient(circle at 50% 50%, #5fb878 0 8%, #2f8f5a 15%, #6b5d52 22%, #3a2a20 27.5%, transparent 28%), radial-gradient(circle at 50% 50%, rgba(127,255,212,.25) 0 29%, transparent 31%), linear-gradient(160deg, #070b1d, #1a1035)',
      alt: 'A small planet with a large chunk bitten out of it',
    },
    load: () => import('./planet-eater'),
  },
  {
    slug: 'waffle-tower',
    title: 'Waffle Tower',
    description:
      'Stack waffles as high as you can. Tap at the right moment, because every overhang gets sliced off.',
    tags: ['2D', 'game', 'high scores'],
    is3D: false,
    thumbnail: {
      background:
        'repeating-linear-gradient(0deg, transparent 0 14px, rgba(90,50,10,.35) 14px 16px), repeating-linear-gradient(90deg, transparent 0 14px, rgba(90,50,10,.35) 14px 16px), linear-gradient(180deg, #f6c46b, #d98b2b)',
      alt: 'A golden waffle grid pattern',
    },
    load: () => import('./waffle-tower'),
  },
];

export const projectBySlug = new Map(projects.map((p) => [p.slug, p]));
