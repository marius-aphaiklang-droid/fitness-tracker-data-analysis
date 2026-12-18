// Keep the numeric editor grammar separate from the scoring policy.
function readings(text, convert) {
  return text.trim() === '' ? [] : text.split(',').map(s => convert(s.trim()));
}

function timestamp(token) {
  if (!/^-?\d+$/.test(token)) throw new TypeError('Separate whole-second readings with commas.');
  return Number(token);
}

function pause(token) {
  const pair = /^(-?\d+)\s*[-–]\s*(-?\d+)$/.exec(token);
  if (!pair) throw new TypeError('Enter each pause as start-end, for example 110-150, 140-180.');
  return [Number(pair[1]), Number(pair[2])];
}

export function formRace({start, turns, finish, backups, neutral, penalty}) {
  return {
    start:timestamp(start), turns:readings(turns,timestamp), finish:timestamp(finish),
    backups:readings(backups,timestamp), neutral:readings(neutral,pause), penalty:timestamp(penalty),
  };
}

export function raceForm(input) {
  return {
    start:String(input.start), finish:String(input.finish), penalty:String(input.penalty??0),
    turns:input.turns.join(', '), backups:(input.backups??[]).join(', '),
    neutral:(input.neutral??[]).map(p=>p.join('-')).join(', '),
  };
}
