import { execFile } from 'node:child_process';
import type { ModelProvider } from '@future-agi/omega-core';

// Keep source out of the command line. The only accepted output is data; no tools
// are needed. Authentication remains with the user's existing Tirion CLI.
export function askTirion(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.platform === 'win32' ? 'tirion.exe' : 'tirion',
      [
        '--mode',
        'ask',
        '--prompt',
        '-',
        '--timeout',
        '180',
        '--no-subagents',
        '--prompt-permission-mode',
        'fail-on-ask',
        '--deny-tool',
        '*',
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 200000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error)
          return reject(new Error('Tirion failed: ' + (stderr.trim() || error.message).slice(-800)));
        if (!stdout.trim()) return reject(new Error('Tirion returned no text'));
        resolve(stdout.trim());
      },
    );
    child.stdin?.on('error', (e) => {
      if ((e as NodeJS.ErrnoException).code !== 'EPIPE') reject(e);
    });
    child.stdin?.end(prompt, 'utf8');
  });
}

export type Respond = (agentId: string, prompt: string) => Promise<string>;
export function provider(respond: Respond): ModelProvider {
  return {
    id: 'mutationwatch',
    supports: ['text'],
    async generate(request) {
      const message = request.messages.findLast((m) => m.role === 'user')?.content;
      if (typeof message !== 'string' || !message.trim()) throw new Error('Missing Omega text input');
      const response = await respond(request.agent.id, request.agent.instructions + '\n\n' + message);
      if (!response.trim() || response.length > 16000) throw new Error('Invalid agent output length');
      return { content: response.trim() };
    },
  };
}
