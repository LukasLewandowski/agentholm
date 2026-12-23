import type { Changes, Quest } from '../../shared/protocol.ts';
import { DEEDS, RARITY_LABEL, rarityFor } from '../../shared/rpg.ts';
import { button, el, modal, plural } from './dom.ts';

/** Koniec wyprawy: co zostało, co zyskasz i co zrobić z jej folderem. */
export function askFinish(quest: Quest, changes: Promise<Changes>, finish: (success: boolean, removeWorktree: boolean) => Promise<void>): void {
  const status = el('p', 'note', 'Sprawdzam, czy coś zostało niezapisane…');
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
  const actions = [button('Ukończona', null, () => void end(true), 'yes'), button('Porzuć', null, () => void end(false), 'no')];
  const dialog = modal('finish', 'Zakończenie wyprawy',
    el('h2', '', 'Zakończyć wyprawę?'), el('p', 'lead', quest.title),
    ...(quest.state === 'busy' ? [el('p', 'trouble', 'Claude jeszcze pracuje. Zakończenie przerwie go w pół zdania.')] : []), status,
    el('p', '', quest.xp ? `Zdobyte w drodze: ${quest.xp}. Za ukończenie dostaniesz jeszcze ${DEEDS.quest.xp} i relikt (${RARITY_LABEL[rarityFor(quest.xp)]}).` : `Za ukończenie dostaniesz ${DEEDS.quest.xp} doświadczenia i relikt, o ile Claude zdążył już odpowiedzieć.`),
    ...(quest.worktree ? [el('label', '', remove, ' Usuń też folder worktree. Gałąź i commity zostają.')] : []),
    problem, el('div', 'actions', ...actions, button('Wróć', 'Esc', () => dialog.close())),
    el('p', 'note', 'Rozmowa zostaje na dysku. Wrócisz do niej z tablicy wypraw albo z terminala.'));
  changes.then(({ files, base }) => {
    status.textContent = !files.length ? 'Wszystko jest zapisane w commitach.' : `${plural(files.length, 'plik różni', 'pliki różnią', 'plików różni')} się ${base}. Zobaczysz je pod klawiszem G.`;
  }, () => { status.hidden = true; });
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}
