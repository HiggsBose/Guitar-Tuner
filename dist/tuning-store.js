(function(root) {
  'use strict';
  const Pitch = typeof module !== 'undefined' && module.exports ? require('./pitch.js') : root.Pitch;
  const KEY = 'string-tuner.configurations.v1';
  const cloneTuning = value => Pitch.normalizeTuning(value);
  function decode(raw) {
    if (!raw) return { current: Pitch.standardTuning(), sets: [] };
    const value = JSON.parse(raw);
    if (value.version !== 1 || !Array.isArray(value.sets) || value.sets.length > 100) throw new Error('保存的配置格式无效');
    const names = new Set();
    const sets = value.sets.map(item => {
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!name || name.length > 40 || names.has(name)) throw new Error('保存的配置名称无效');
      names.add(name);
      return { name, tuning: cloneTuning(item.tuning) };
    });
    return { current: cloneTuning(value.current), sets };
  }
  function encode(current, sets) {
    const raw = JSON.stringify({ version: 1, current, sets });
    decode(raw);
    return raw;
  }
  function saveSet(sets, name, tuning) {
    name = name.trim();
    if (!name || name.length > 40) throw new Error('请输入 1–40 个字的配置名称');
    const existing = sets.findIndex(item => item.name === name);
    if (existing < 0 && sets.length >= 100) throw new Error('最多保存 100 组配置，请先删除不需要的配置');
    const result = sets.map(item => ({ name: item.name, tuning: cloneTuning(item.tuning) }));
    const item = { name, tuning: cloneTuning(tuning) };
    if (existing >= 0) result[existing] = item; else result.push(item);
    return result;
  }
  const api = { KEY, decode, encode, saveSet };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TuningStore = api;
})(typeof window === 'undefined' ? globalThis : window);
