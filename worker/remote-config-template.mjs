import {bundledDefaults, parseStrictJson, validateConfiguration} from '../shared/game-config.mjs';
import {RemoteConfigError} from './remote-config-firebase.mjs';

const groups = new Set(Object.keys(bundledDefaults));
const protectedKeys = new Set(['config_metadata', 'facility_unlock_config', 'starting_money', 'xp_to_next_level']);
export const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const invalid = (message, details = {}) => new RemoteConfigError(422, 'GAME_CONFIG_INVALID', message, details);

export function canonical(value, depth = 0) {
  if (depth > 64) throw invalid('Configuration nesting exceeds the supported depth.');
  if (Array.isArray(value)) return '[' + value.map(item => canonical(item, depth + 1)).join(',') + ']';
  if (isRecord(value)) {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key], depth + 1)).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function templateBody(template) {
  const {version, ...body} = template;
  return body;
}

function parameters(template) {
  const entries = new Map();
  const containers = [template.parameters, ...Object.values(template.parameterGroups ?? {}).map(group => group.parameters)];
  for (const container of containers) {
    for (const [key, value] of Object.entries(container ?? {})) {
      if (entries.has(key)) throw invalid(`Firebase contains more than one parameter named ${key}.`);
      entries.set(key, {container, value});
    }
  }
  return entries;
}

function decode(value, key) {
  if (!value || value.useInAppDefault === true) return undefined;
  if (typeof value.value !== 'string') throw invalid(`${key} uses a dynamic Firebase value that cannot be checked against the Unity schema.`);
  if (!groups.has(key)) return value.value;
  try { return parseStrictJson(value.value, key); }
  catch { throw invalid(`${key} contains invalid nested JSON, duplicate object keys, or non-integer tokens in integer fields.`); }
}

export function revisionOf(template) {
  return decode(parameters(template).get('config_metadata')?.value.defaultValue, 'config_metadata')?.revision ?? null;
}

function setDefault(template, entries, key, value) {
  const existing = entries.get(key);
  if (!existing) {
    template.parameters ??= {};
    template.parameters[key] = {valueType:'JSON', defaultValue:{value:JSON.stringify(value)}};
    return;
  }
  const previous = existing.value.defaultValue;
  if (typeof previous?.value === 'string' && canonical(decode(previous, key)) === canonical(value)) return;
  if (previous && typeof previous.value !== 'string' && previous.useInAppDefault !== true) {
    throw invalid(`${key} has a dynamic default value. Review it in Firebase before making edits here.`);
  }
  const {useInAppDefault, ...attributes} = previous ?? {};
  existing.value.defaultValue = {...attributes, value:JSON.stringify(value)};
}

export function prepareTemplate(current, changes, rollback, revision) {
  const candidate = structuredClone(templateBody(rollback ?? current));
  const currentEntries = parameters(current);
  const candidateEntries = parameters(candidate);

  if (rollback) {
    for (const key of protectedKeys) {
      if (currentEntries.has(key) && !candidateEntries.has(key)) {
        throw invalid(`Rollback would remove protected parameter ${key}. Choose a version that retains it.`);
      }
    }
  } else {
    for (const [key, value] of Object.entries(changes)) {
      if (!groups.has(key)) throw invalid(`${key} is not an editable Unity group.`);
      const expectsArray = Array.isArray(bundledDefaults[key]);
      if (expectsArray ? !Array.isArray(value) : !isRecord(value)) {
        throw invalid(`${key} must contain ${expectsArray ? 'a JSON array' : 'a JSON object'}.`);
      }
      if (key !== 'config_metadata') setDefault(candidate, candidateEntries, key, value);
    }
  }

  const entry = candidateEntries.get('config_metadata');
  const metadata = decode(entry?.value.defaultValue, 'config_metadata');
  const nextMetadata = {...metadata, ...changes?.config_metadata};
  if (!entry && !changes?.config_metadata) throw invalid('A compatible config_metadata group is required to publish.');

  // Ignore a client-supplied revision when deciding whether any configuration values changed.
  if ('revision' in nextMetadata) nextMetadata.revision = metadata?.revision;
  if (nextMetadata.revision === undefined) delete nextMetadata.revision;
  setDefault(candidate, candidateEntries, 'config_metadata', nextMetadata);
  const changesBeforeRevision = templateDiff(current, candidate);
  if (!changesBeforeRevision.length) throw new RemoteConfigError(422, 'NO_CHANGES', 'There are no configuration changes to publish.');

  nextMetadata.revision = revision;
  setDefault(candidate, parameters(candidate), 'config_metadata', nextMetadata);
  validateTemplate(candidate);
  candidate.version = {description:`CDS admin ${revision}`};
  return {candidate, diff:templateDiff(current, candidate)};
}

function validateTemplate(template) {
  const selected = new Map();
  const byCondition = new Map();
  for (const [key, {value}] of parameters(template)) {
    if (!groups.has(key) && !protectedKeys.has(key)) continue;
    selected.set(key, decode(value.defaultValue, key));
    for (const [condition, variant] of Object.entries(value.conditionalValues ?? {})) {
      if (!byCondition.has(condition)) byCondition.set(condition, new Map());
      byCondition.get(condition).set(key, decode(variant, key));
    }
  }

  // A true condition overrides lower-priority values. Enumerate all distinct results for game keys;
  // conditions applying only to unrelated parameters do not affect Unity validation.
  let scenarios = [selected];
  for (const {name} of [...(template.conditions ?? [])].reverse()) {
    const variants = byCondition.get(name);
    if (!variants) continue;
    const unique = new Map();
    for (const scenario of scenarios) {
      for (const state of [scenario, new Map([...scenario, ...variants])]) {
        unique.set(canonical(Object.fromEntries([...state].filter(([,value]) => value !== undefined))), state);
      }
    }
    if (unique.size > 64) throw invalid('Firebase conditions produce more than 64 distinct gameplay configurations. Simplify the known game overrides before publishing here.');
    scenarios = [...unique.values()];
  }

  for (const scenario of scenarios) {
    const values = Object.fromEntries([...scenario].filter(([,value]) => value !== undefined));
    const issues = validateConfiguration(values);
    if (issues.length) throw invalid('The template contains a configuration that Unity would reject.', {issues});
  }
}

function comparable(template) {
  const copy = structuredClone(templateBody(template));
  for (const [key, {value}] of parameters(copy)) {
    // Existing blank Firebase containers and the implicit STRING type are equivalent to omission.
    if (value.description === '') delete value.description;
    if (!Object.keys(value.conditionalValues ?? {}).length) delete value.conditionalValues;
    if (value.valueType === 'STRING') delete value.valueType;
    if (!groups.has(key)) continue;
    for (const wrapper of [value.defaultValue, ...Object.values(value.conditionalValues ?? {})]) {
      if (typeof wrapper?.value !== 'string') continue;
      try { wrapper.value = parseStrictJson(wrapper.value); } catch { /* Keep malformed historical values visible in diffs. */ }
    }
  }
  for (const group of Object.values(copy.parameterGroups ?? {})) {
    if (group.description === '') delete group.description;
    if (!Object.keys(group.parameters ?? {}).length) delete group.parameters;
  }
  if (!copy.conditions?.length) delete copy.conditions;
  if (!Object.keys(copy.parameterGroups ?? {}).length) delete copy.parameterGroups;
  if (!Object.keys(copy.parameters ?? {}).length) delete copy.parameters;
  return copy;
}

export function sameTemplate(left, right) {
  return canonical(comparable(left)) === canonical(comparable(right));
}

export function templateDiff(before, after) {
  const rows = [];
  function compare(left, right, path) {
    if (left === right) return;
    if (Array.isArray(left) && Array.isArray(right)) {
      for (let i = 0; i < Math.max(left.length, right.length); i++) compare(left[i], right[i], `${path}[${i}]`);
    } else if (isRecord(left) && isRecord(right)) {
      for (const key of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
        const nextPath = /^[A-Za-z_$][\w$]*$/.test(key) ? (path ? `${path}.${key}` : key) : `${path}[${JSON.stringify(key)}]`;
        compare(Object.hasOwn(left, key) ? left[key] : undefined, Object.hasOwn(right, key) ? right[key] : undefined, nextPath);
      }
    } else {
      rows.push({path, before:left ?? null, after:right ?? null});
    }
  }
  compare(comparable(before), comparable(after), '');
  return rows;
}
