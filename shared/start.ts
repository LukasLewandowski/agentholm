// Kontrakt między ekranem startowym a jego serwerem.

/** Czego brakuje grze: zależności albo zbudowanej strony. */
export type Missing = 'install' | 'build' | null;

export interface StartInfo {
  viewer: string | null;
  missing: Missing;
  /** Proponowany folder projektu. */
  folder: string | null;
}

export interface PlayRequest {
  /** null: demo z udawanym agentem. */
  folder: string | null;
}
