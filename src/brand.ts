// Branding for the editions of the app. One codebase, several builds; the
// edition is a build-time switch (VITE_APP_EDITION) so nothing about the app's
// behaviour changes, only the names, the logos and the dedication.
//
//   personal    his own copy, Almabani
//   gift        the gift copy, no company
//   betterhome  the copy for his employer: Better Home, Midtown East
//
// Everything the Better Home copy says can be set from .env.betterhome, so his
// logos, the project name and the phone number can be filled in without
// touching code.
import { ICON_DATA_URI } from './lib/icon';

export type Edition = 'personal' | 'gift' | 'betterhome';

const env = import.meta.env;
const edition: Edition =
  env.VITE_APP_EDITION === 'gift' ? 'gift' : env.VITE_APP_EDITION === 'betterhome' ? 'betterhome' : 'personal';

// The logos are plain files under public/brand: inlined as base64 they added
// 260 KB to the bundle, which the phone had to download before the first screen.
const asset = (file: string) => `${import.meta.env.BASE_URL}brand/${file}`;

// the build this bundle came from: the commit and the minute it was built, so
// a phone can say which build it is running instead of being guessed at
export const BUILD = {
  id: __BUILD_ID__,
  commit: __BUILD_COMMIT__,
  at: __BUILD_AT__,
};

const common = {
  version: '2.0.0',
  build: BUILD.id,
  ownerPhone: '+201067901050',
  caption: '' as string,
  // the app icon set and the install manifest: each edition ships its own
  manifest: 'manifest.webmanifest',
  icons: {
    favicon: 'icons/favicon-64.png',
    appleTouch: 'icons/apple-touch-icon.png',
    icon192: 'icons/icon-192.png',
    icon512: 'icons/icon-512.png',
    maskable: 'icons/maskable-512.png',
  },
};

const icon = (file: string) => `${import.meta.env.BASE_URL}${file}`;

export const BRAND =
  edition === 'gift'
    ? {
        ...common,
        edition,
        title: 'حصر شامل - هدية',
        owner: 'إهداء من المهندس عماد ابراهيم سلامه',
        company: 'برنامج الحصر الشامل',
        logo: asset('logo-gift.png'),
        logoAlt: 'EI',
      }
    : edition === 'betterhome'
      ? {
          ...common,
          edition,
          title: env.VITE_BRAND_TITLE || 'Better Home',
          owner: env.VITE_BRAND_DEDICATION || 'إهداء من المهندس عماد ابراهيم سلامه',
          company: env.VITE_BRAND_COMPANY || 'Better Home',
          // the project line under the logo, and the phone printed with the dedication
          caption: env.VITE_BRAND_CAPTION || 'خاص بمشروع Midtown East',
          ownerPhone: env.VITE_BRAND_PHONE || common.ownerPhone,
          logo: asset(env.VITE_BRAND_LOGO || 'logo-betterhome.png'),
          logoAlt: 'Better Home',
          manifest: 'betterhome/manifest.webmanifest',
          icons: {
            favicon: icon('betterhome/favicon-64.png'),
            appleTouch: icon('betterhome/apple-touch-icon.png'),
            icon192: icon('betterhome/icon-192.png'),
            icon512: icon('betterhome/icon-512.png'),
            maskable: icon('betterhome/maskable-512.png'),
          },
        }
      : {
          ...common,
          edition,
          title: 'برنامج الحصر الشامل',
          owner: 'مهندس/ عماد ابراهيم سلامه',
          company: 'خاص بشركة المباني للمقاولات',
          logo: asset('logo.png'),
          logoAlt: 'Almabani',
        };

export const ICON = ICON_DATA_URI;
