import { describe, expect, it } from 'vitest';
import { FakeDynamo } from './helpers/fakeDynamo';
import { consumeDailyQuota } from '../src/lib/quota';

// Trava de custo do assistente: limite diário global.

describe('consumeDailyQuota', () => {
  it('permite até o limite do dia e bloqueia a partir daí', async () => {
    const db = new FakeDynamo(['I']);
    const dia = new Date('2026-12-22T15:00:00Z');
    const usar = () => consumeDailyQuota(db as never, 'I', 'assistant', 3, dia);

    expect(await usar()).toBe(true);
    expect(await usar()).toBe(true);
    expect(await usar()).toBe(true);
    expect(await usar()).toBe(false); // 4ª tentativa: limite de 3 atingido
    expect(db.get('I', 'quota#assistant#2026-12-22')!.contagem).toBe(3);
  });

  it('o contador recomeça no dia seguinte', async () => {
    const db = new FakeDynamo(['I']);
    await consumeDailyQuota(db as never, 'I', 'assistant', 1, new Date('2026-12-22T23:59:00Z'));
    expect(await consumeDailyQuota(db as never, 'I', 'assistant', 1, new Date('2026-12-22T23:59:30Z'))).toBe(false);
    expect(await consumeDailyQuota(db as never, 'I', 'assistant', 1, new Date('2026-12-23T00:00:10Z'))).toBe(true);
  });

  it('cada recurso tem a sua cota', async () => {
    const db = new FakeDynamo(['I']);
    const dia = new Date('2026-12-22T10:00:00Z');
    await consumeDailyQuota(db as never, 'I', 'assistant', 1, dia);
    expect(await consumeDailyQuota(db as never, 'I', 'outro', 1, dia)).toBe(true);
  });
});
