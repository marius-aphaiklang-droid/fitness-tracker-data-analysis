import {judge} from './judge.mjs';
import {auditWindows} from './intervals.mjs';

// Use the same two calculations for examples, manual input and replayed cases.
export function scoreRace(input) {
  const result = judge(input);
  if (result.status === 'hold') return {input,result};
  const audit = auditWindows(input.neutral ?? [], input.start, input.finish);
  if (audit.unionSeconds !== result.neutralized) throw new Error('Conflicting interval calculations');
  const net = input.finish - input.start - audit.unionSeconds + (input.penalty ?? 0);
  if (net !== result.net) throw new Error('Conflicting finish times');
  return {input,result,audit};
}
