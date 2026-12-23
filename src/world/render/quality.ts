export const QUALITIES = ['low', 'medium', 'high', 'ultra'] as const;
export type QualityName = (typeof QUALITIES)[number];

export interface Quality {
  pixelRatio: number;
  samples: number;
  /** Rozmiar wypalanych faktur. */
  maps: number;
  shadow: number;
  /** Cienie od ogniska; 0 wyłącza. */
  fireShadow: number;
  ao: boolean;
  /** Kroki marszu przez mgłę; 0 zostawia zwykłą mgłę bez smug. */
  fog: number;
  /** Kępy trawy. */
  grass: number;
  lens: boolean;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { pixelRatio: 1, samples: 0, maps: 256, shadow: 1024, fireShadow: 0, ao: false, fog: 0, grass: 5000, lens: false },
  medium: { pixelRatio: 1.25, samples: 2, maps: 512, shadow: 2048, fireShadow: 0, ao: true, fog: 10, grass: 13000, lens: false },
  high: { pixelRatio: 1.35, samples: 4, maps: 512, shadow: 2048, fireShadow: 512, ao: true, fog: 12, grass: 20000, lens: true },
  ultra: { pixelRatio: 2, samples: 4, maps: 1024, shadow: 4096, fireShadow: 1024, ao: true, fog: 28, grass: 38000, lens: true },
};
