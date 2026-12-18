import {normalizeRace} from '../race-input.mjs';

// Keep the numeric editor grammar separate from the scoring policy.
function readings(text, convert) {
  return text.trim() === '' ? [] : text.split(',').map(s => convert(s.trim()));
}

function timestamp(token, hint = 'Enter a whole number of seconds.') {
  if (!/^-?\d+$/.test(token)) throw new TypeError(hint);
  return Number(token);
}

function crossing(token) {
  return timestamp(token,'Use whole seconds separated by commas, e.g. 100, 200.');
}

function pause(token) {
  const pair = /^(-?\d+)\s*[-–]\s*(-?\d+)$/.exec(token);
  if (!pair) throw new TypeError('Enter each pause as start-end, for example 110-150, 140-180.');
  return [Number(pair[1]), Number(pair[2])];
}

// Validate in tab order, including transport bounds, before moving to the next field.
const controls = [
  ['start','Start',timestamp],
  ['finish','Finish',timestamp],
  ['penalty','Penalty',timestamp],
  ['turns','Chip reads',text => readings(text,crossing)],
  ['backups','Marshal reads',text => readings(text,crossing)],
  ['neutral','Pauses',text => readings(text,pause)],
];

export function formRace(values) {
  let race = {start:0,finish:0,turns:[]};
  for (const [field,label,parse] of controls) {
    let value;
    try {
      const text = values?.[field];
      if (typeof text !== 'string') throw new TypeError('Enter a timing value.');
      value = parse(text);
      race = normalizeRace({...race,[field]:value});
    } catch (error) {
      error.field = field;
      // The grammar produces dense lists, so only the transport length can fail here.
      const hint = Array.isArray(value) && error instanceof TypeError ?
        'Use at most 32 entries.' : error.message;
      error.message = label+' — '+hint;
      throw error;
    }
  }
  return race;
}

export function raceForm(input) {
  return {
    start:String(input.start), finish:String(input.finish), penalty:String(input.penalty??0),
    turns:input.turns.join(', '), backups:(input.backups??[]).join(', '),
    neutral:(input.neutral??[]).map(p=>p.join('-')).join(', '),
  };
}
