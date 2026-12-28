import { pickerMessage } from './picker-message';

describe('pickerMessage', () => {
  it('tells an empty list from a search without results', () => {
    expect(pickerMessage('teams')).toBe('No teams yet');
    expect(pickerMessage('teams', { query: '  ' })).toBe('No teams yet');
    expect(pickerMessage('teams', { query: 'ops' })).toBe('No teams found');
  });

  it('puts loading and failure before the empty wording', () => {
    expect(pickerMessage('teams', { query: 'ops', loading: true, failed: true })).toBe('Loading teams…');
    expect(pickerMessage('teams', { query: 'ops', failed: true })).toBe('Could not load teams.');
  });
});
