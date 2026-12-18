// Explain the current score separately from the immutable examples in the pack.
export const names = {
  neutral:'Overlapping stoppages', recovery:'Missing crossing', minimum:'Minimum leg time',
  echo:'Repeated chip reads', conflict:'Conflicting evidence', clock:'Race clock',
};
export const reasons = {
  invalid_turns:'Each chip reading must fall between the start and finish.',
  invalid_backups:'Each marshal reading must fall between the start and finish.',
  short_leg:'A leg took less than 60 seconds before adjustments. Check the crossing times.',
  invalid_neutral:'Each pause must start before it ends and stay within the race clock.',
  extra_backup:'Extra manual readings need reconciliation. Review the original log.',
  turn_order:'Chip readings must increase strictly. Check for duplicates or reversed times.',
  turn_count:'Check the original log. The race requires two crossings and allows one replacement.',
  missing_backup:'One chip reading is missing. Request one independent marshal record.',
  invalid_clock:'Use one clock between 0 and 86400 seconds. Finish must follow start.',
  invalid_penalty:'The penalty must be between 0 and 3600 whole seconds.',
};

export function proposalFor({input, result, audit}, retained) {
  // Seed only a new example. An empty edit is deliberate and must stay empty.
  if (retained !== undefined) return retained;
  return String(result.status === 'ok' ? Math.max(0,result.net-audit.duplicateSeconds) :
    Math.min(90000,Math.max(0,input.finish-input.start)));
}

export function describeRule(id, {input, result:r, audit}) {
  const held = r.status === 'hold';
  switch (id) {
    case 'clock':
      if (['invalid_clock','invalid_penalty','invalid_turns'].includes(r.code)) return reasons[r.code];
      return held ? 'The clock runs from '+input.start+' to '+input.finish+' s. No time awarded.' :
        r.elapsed+' s elapsed, minus '+r.neutralized+' s for pauses, plus '+r.penalty+' s in penalties = '+r.net+' s.';
    case 'neutral':
      if (r.code === 'invalid_neutral') return reasons[r.code];
      return 'Deduct '+audit.unionSeconds+' s once.'+
        (audit.duplicateSeconds ? ' Counting each pause in full would deduct '+audit.duplicateSeconds+' s too much.' :
          ' The pauses do not overlap.');
    case 'minimum': {
      if (held) return reasons.short_leg;
      const [a,b] = r.turns;
      return 'All three legs meet the 60 s minimum ('+[a-input.start,b-a,input.finish-b].join(', ')+' s).';
    }
    case 'recovery':
      if (['missing_backup','invalid_backups'].includes(r.code)) return reasons[r.code];
      if (r.code === 'extra_backup') return 'One missing crossing allows only one independent marshal reading.';
      return 'One marshal reading at '+input.backups[0]+' s fills the gap. Check the signed log for independence.';
    case 'echo':
      if (r.code === 'turn_order') return reasons[r.code];
      return 'Ignore repeat reads within 3 s of the last retained crossing.'+
        (held ? '' : ' Accepted crossings at '+r.turns.join(' and ')+' s.');
    case 'conflict':
      return reasons[r.code];
    default: throw new Error('Unknown rule');
  }
}

export function verificationLabel(imported) {
  if (!imported) return 'Six rule receipts checked locally';
  return imported.pinned ? 'Input hash matches · six rule receipts checked' :
    'Consistency only · no independent input hash';
}
