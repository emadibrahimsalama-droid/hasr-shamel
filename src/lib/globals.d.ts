// The bridges the app talks to outside the browser: the Android saver that
// writes a report to the phone, and the Neutralino desktop runtime. Neither is
// typed anywhere, so declare them once here instead of casting at every use.
interface AndroidSaverBridge {
  saveState?: (state: string) => void;
  loadState?: () => string | null;
  saveBlob?: (filename: string, base64: string, mime: string) => void;
}

declare global {
  interface Window {
    AndroidSaver?: AndroidSaverBridge;
    Neutralino?: any;
    __nlReady?: boolean;
  }
}

export {};
