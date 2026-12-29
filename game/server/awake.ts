import { type ChildProcess, spawn } from 'node:child_process';

/**
 * Nie pozwala Macowi zasnąć z bezczynności. Ekran może zgasnąć, a zamknięta klapa i tak usypia.
 * `-w` puszcza Maca także wtedy, gdy gra padnie bez pożegnania. Poza macOS nic nie robi.
 */
export function macAwake(platform: NodeJS.Platform = process.platform, command = '/usr/bin/caffeinate'): (on: boolean) => void {
  let guard: ChildProcess | null = null;
  return (on) => {
    if (platform !== 'darwin' || on === (guard !== null)) return;
    if (!on) {
      guard!.kill();
      guard = null;
      return;
    }
    const child = spawn(command, ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
    const gone = () => { if (guard === child) guard = null; };
    child.on('error', gone).on('exit', gone).unref();
    guard = child;
  };
}
