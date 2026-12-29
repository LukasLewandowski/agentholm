import { z } from 'zod';
import { SHARES, WINDOWS } from '../shared/allowance.ts';
import { EFFORTS, MAX_IMAGES, MODES } from '../shared/protocol.ts';

const id = z.string().min(1).max(200);
const path = z.string().trim().min(1).max(4000);
const quest = id;

/**
 * Wszystko, o co przeglądarka może poprosić serwer. Sprawdzamy kształt każdej wiadomości,
 * bo po tej stronie zaczyna się prawdziwy komputer: foldery, git i Claude Code.
 */
export const ACT = z.discriminatedUnion('act', [
  // Rozmowa
  z.object({
    act: z.literal('prompt'), quest, text: z.string().max(400_000), to: id.nullable(),
    images: z.array(z.object({ type: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp']), data: z.string().regex(/^[\w+/]+=*$/) })).max(MAX_IMAGES).default([]),
  }).refine((m) => m.text.trim() !== '' || m.images.length > 0),
  z.object({
    act: z.literal('verdict'), id,
    verdict: z.discriminatedUnion('decision', [
      z.object({ decision: z.literal('allow') }), z.object({ decision: z.literal('always') }),
      z.object({ decision: z.literal('deny'), message: z.string().max(20_000) }),
      z.object({ decision: z.literal('answer'), answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])) }),
    ]),
  }),
  z.object({ act: z.literal('interrupt'), quest }),
  z.object({ act: z.literal('dismiss'), actor: id }),
  z.object({ act: z.literal('read'), quest }),
  z.object({ act: z.literal('seen'), quest, ids: z.array(z.number().int()).max(1000) }),
  // Wyprawy
  z.object({ act: z.literal('projects') }),
  z.object({ act: z.literal('folders'), typed: z.string().max(4000) }),
  z.object({ act: z.literal('survey'), path }),
  z.object({
    act: z.literal('embark'), path, title: z.string().trim().max(200).default(''),
    /** Nazwa gałęzi: gra założy dla niej osobny worktree. */
    branch: z.string().trim().min(1).max(200).nullable().default(null),
    /** Od której gałęzi ma wyrosnąć; null: od głównej. */
    from: z.string().trim().min(1).max(200).nullable().default(null),
    /** Rozmowa z Claude Code, którą ta wyprawa ma podjąć. */
    resume: id.nullable().default(null),
    task: z.string().max(400_000).default(''),
    /** Obowiązują od pierwszego słowa zadania; null: jak w ustawieniach Claude Code. */
    model: id.nullable().default(null), effort: z.enum(EFFORTS).nullable().default(null), mode: z.enum(MODES).default('default'),
  }),
  /** Drugie uruchomienie gry z terminala: otwórz wyprawę w tym folderze. */
  z.object({ act: z.literal('welcome'), path, resume: id.nullable().default(null) }),
  z.object({ act: z.literal('rename'), quest, title: z.string().trim().min(1).max(200) }),
  z.object({ act: z.literal('tune'), quest, model: id.optional(), mode: z.enum(MODES).optional() }),
  z.object({ act: z.literal('finish'), quest, success: z.boolean(), removeWorktree: z.boolean().default(false) }),
  z.object({ act: z.literal('lore'), quest }),
  z.object({ act: z.literal('files'), quest, query: z.string().max(500) }),
  z.object({ act: z.literal('changes'), quest }),
  // Rycerz i gra
  z.object({ act: z.literal('learn'), talent: z.enum(['blade', 'guard', 'stride', 'whirl', 'flame', 'thunder']) }),
  z.object({ act: z.literal('wear'), slot: z.enum(['cloak', 'blade', 'aura']), relic: id.nullable() }),
  z.object({ act: z.literal('trial'), wave: z.number().int().min(0).max(999) }),
  z.object({ act: z.literal('engine'), kind: z.enum(['installed', 'bundled']) }),
  /** Przy jakim zużyciu planu wszyscy stają; null: nigdy. */
  z.object({ act: z.literal('share'), window: z.enum(WINDOWS), share: z.literal(SHARES).nullable() }),
  /** Czy po odnowieniu okna przerwane wyprawy mają ruszyć same. */
  z.object({ act: z.literal('resume'), on: z.boolean() }),
  z.object({ act: z.literal('awake'), on: z.boolean() }),
  /** Pracuj mimo osiągniętego progu, aż okno się odnowi. */
  z.object({ act: z.literal('onward') }),
]);

export type Act = z.output<typeof ACT>;
/** To samo, zanim serwer dopisze wartości domyślne. */
export type Ask = z.input<typeof ACT>;
export type ActOf<K extends Act['act']> = Extract<Act, { act: K }>;
export type Verdict = ActOf<'verdict'>['verdict'];
