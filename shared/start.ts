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
  /** Folder pierwszej wyprawy; null wraca do zapisanych. */
  folder: string | null;
  /** Udawani agenci zamiast Claude Code. */
  demo: boolean;
}
