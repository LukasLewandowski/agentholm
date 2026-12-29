import { tr } from '../../../shared/lang.ts';
import type { Changes, Quest } from '../../shared/protocol.ts';
import { DEEDS, RARITY_LABEL, rarityFor, rarityLeft } from '../../shared/rpg.ts';
import { button, el, modal, plural } from './dom.ts';

/** Obietnica nagrody. Mówi o relikcie, który gracz naprawdę dostanie, a nie o klasie, z której może już mieć wszystko. */
export function promise(xp: number, owned: string[]): string {
  const rarity = rarityLeft(owned, rarityFor(xp));
  const { xp: more } = DEEDS.quest;
  const relic = rarity && tr(` i relikt (${RARITY_LABEL[rarity]})`, ` and a relic (${RARITY_LABEL[rarity]})`);
  if (xp) return tr(`Zdobyte w drodze: ${xp}. Za ukończenie dostaniesz jeszcze ${more}${relic ?? '. Wszystkie relikty, na które stać tę wyprawę, już masz'}.`, `Earned on the way: ${xp}. Finishing gives you another ${more}${relic ?? '. You already own every relic this quest can bring'}.`);
  return tr(`Za ukończenie dostaniesz ${more} doświadczenia${relic ?? ''}, o ile Claude zdążył już odpowiedzieć.`, `Finishing gives you ${more} experience${relic ?? ''}, as long as Claude has already answered.`);
}

/** Koniec wyprawy: co zostało, co zyskasz i co zrobić z jej folderem. */
export function askFinish(quest: Quest, relics: string[], changes: Promise<Changes>, finish: (success: boolean, removeWorktree: boolean) => Promise<void>): void {
  const status = el('p', 'note', tr('Sprawdzam, czy coś zostało niezapisane…', 'Checking for anything left unsaved…'));
  const problem = el('p', 'trouble');
  problem.hidden = true;
  problem.setAttribute('role', 'alert');
  const remove = el('input');
  remove.type = 'checkbox';
  const end = async (success: boolean) => {
    actions.forEach((b) => { b.disabled = true; });
    try {
      await finish(success, remove.checked);
      dialog.close();
    } catch (error) {
      problem.textContent = (error as Error).message;
      problem.hidden = false;
      actions.forEach((b) => { b.disabled = false; });
    }
  };
  const actions = [button(tr('Ukończona', 'Finished'), null, () => void end(true), 'yes'), button(tr('Porzuć', 'Abandon'), null, () => void end(false), 'no')];
  const dialog = modal('finish', tr('Zakończenie wyprawy', 'End of the quest'),
    el('h2', '', tr('Zakończyć wyprawę?', 'End this quest?')), el('p', 'lead', quest.title),
    ...(quest.state === 'busy' ? [el('p', 'trouble', tr('Claude jeszcze pracuje. Zakończenie przerwie go w pół zdania.', 'Claude is still working. Ending the quest will cut it off mid-sentence.'))] : []), status,
    el('p', '', promise(quest.xp, relics)),
    ...(quest.worktree ? [el('label', '', remove, tr(' Usuń też folder worktree. Gałąź i commity zostają.', ' Also delete the worktree folder. The branch and its commits stay.'))] : []),
    problem, el('div', 'actions', ...actions, button(tr('Wróć', 'Back'), 'Esc', () => dialog.close())),
    el('p', 'note', tr('Rozmowa zostaje na dysku. Wrócisz do niej z tablicy wypraw albo z terminala.', 'The conversation stays on disk. You can return to it from the quest board or the terminal.')));
  changes.then(({ files, hidden, base }) => {
    status.textContent = !files.length ? tr('Wszystko jest zapisane w commitach.', 'Everything is saved in commits.')
      : `${plural(files.length + hidden, ['plik zmieniony', 'pliki zmienione', 'plików zmienionych'], ['file changed', 'files changed'])} ${base}. ${tr('Zobaczysz je pod klawiszem G.', 'Press G to see them.')}`;
  }, () => { status.hidden = true; });
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}
