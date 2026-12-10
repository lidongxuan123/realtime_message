import { collectAShare } from './collectors/ashare.js';
import { collectUS } from './collectors/us.js';
import { collectCrypto } from './collectors/crypto.js';
import { collectFutures } from './collectors/futures.js';
import { collectForex } from './collectors/forex.js';
import { collectMacro } from './collectors/macro.js';
import { displayDate, nowBJ } from './lib/time.js';

const TASKS = {
  ashare: collectAShare,
  us: collectUS,
  crypto: collectCrypto,
  futures: collectFutures,
  forex: collectForex,
  macro: collectMacro,
};

export async function collectAll() {
  const t = nowBJ();
  const data = {
    dateKey: t.dateKey,
    displayDate: displayDate(t.dateKey),
    generatedAt: t.iso,
    stamp: t.stamp,
    errors: [],
  };

  await Promise.all(
    Object.entries(TASKS).map(async ([key, fn]) => {
      try {
        data[key] = await fn();
      } catch (err) {
        data[key] = null;
        data.errors.push({ section: key, message: err?.message || String(err) });
      }
    })
  );

  return data;
}
