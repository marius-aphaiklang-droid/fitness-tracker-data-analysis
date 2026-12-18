// Keep the handoff numeric. The scorer decides whether a clock or split is plausible.
const fields = ['start', 'turns', 'finish', 'backups', 'neutral', 'penalty'];

function seconds(value, min = -86400, max = 172800) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError('Expected whole seconds from '+min+' to '+max);
  }
  return value === 0 ? 0 : value;
}

function ownValue(source, key) {
  const field = Object.getOwnPropertyDescriptor(source, key);
  if (!field?.enumerable || !Object.hasOwn(field, 'value')) {
    throw new TypeError('Missing or invalid timing field');
  }
  return field.value;
}

function list(values, convert = seconds) {
  if (!Array.isArray(values) || values.length > 32 ||
      Reflect.ownKeys(values).length !== values.length + 1) {
    throw new TypeError('Expected a dense list of up to 32 readings');
  }
  return Array.from({length:values.length}, (_, i) => convert(ownValue(values, i)));
}

function pair(values) {
  if (!Array.isArray(values) || values.length !== 2) {
    throw new TypeError('Each stoppage needs a start and end');
  }
  return list(values);
}

export function normalizeRace(value) {
  if (!value || typeof value !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).some(key => !fields.includes(key))) {
    throw new TypeError('Only race timing fields are allowed');
  }
  const optional = (key, fallback) => Object.hasOwn(value, key) ? ownValue(value, key) : fallback;
  return {
    start: seconds(ownValue(value, 'start')),
    turns: list(ownValue(value, 'turns')),
    finish: seconds(ownValue(value, 'finish')),
    backups: list(optional('backups', [])),
    neutral: list(optional('neutral', []), pair),
    penalty: seconds(optional('penalty', 0)),
  };
}

export function normalizeProposal(value) {
  return seconds(value, 0, 90000);
}
