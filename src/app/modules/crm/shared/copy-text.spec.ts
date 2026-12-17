import { vi } from 'vitest';
import { copyText } from './copy-text';

describe('copyText', () => {
  const originalExecCommand = document.execCommand;

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
    if (originalExecCommand) {
      document.execCommand = originalExecCommand;
    } else {
      Reflect.deleteProperty(document, 'execCommand');
    }
  });

  it('uses navigator.clipboard when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(copyText('https://example.test/support/tok')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://example.test/support/tok');
  });

  it('falls back to execCommand on plain-HTTP origins where navigator.clipboard is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const execCommand = vi.fn().mockReturnValue(true);
    document.execCommand = execCommand;

    await expect(copyText('http://meedo.example.test/support/tok')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('returns false when both clipboard APIs fail or are unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    Reflect.deleteProperty(document, 'execCommand');

    await expect(copyText('http://meedo.example.test/support/tok')).resolves.toBe(false);
  });
});
