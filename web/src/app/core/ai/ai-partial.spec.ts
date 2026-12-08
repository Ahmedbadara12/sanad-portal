import { describe, expect, it } from 'vitest';
import { draftFromPartial } from './ai.service';

describe('draftFromPartial', () => {
  it('returns nothing until the draft key appears', () => {
    expect(draftFromPartial('{"suggestedType":"CLA')).toBe('');
  });

  it('reads a draft that is still being written', () => {
    const raw = '{"draftReply":"نفيدكم بأن الطلب قيد المراجعة';
    expect(draftFromPartial(raw)).toBe('نفيدكم بأن الطلب قيد المراجعة');
  });

  it('unescapes quotes and newlines the model wrote', () => {
    const raw = '{"draftReply":"first line\\nsecond \\"quoted\\" line","suggestedType":"CLAIM"}';
    expect(draftFromPartial(raw)).toBe('first line\nsecond "quoted" line');
  });
});
