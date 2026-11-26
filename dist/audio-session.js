'use strict';
// All three tools share the document's OS audio session, even with separate AudioContexts.
const AudioRoute = (() => {
  let owner = null, requestedType = 'auto';
  function setType(type) {
    try {
      const session = globalThis.navigator?.audioSession;
      if (session && session.type !== type) session.type = type;
    } catch (_) { /* Some browsers expose a read-only or restricted audio session. */ }
  }
  function begin(tool, type) {
    owner = tool; requestedType = type;
    setType(type);
  }
  function afterCapture() {
    // A late microphone grant can switch the physical route after an output has started.
    if (requestedType === 'play-and-record') return;
    if (requestedType === 'playback') setType('auto');
    setType('playback');
    if (requestedType === 'auto') setType('auto');
  }
  function end(tool) {
    if (owner !== tool) return;
    const wasCapture = requestedType === 'play-and-record';
    owner = null; requestedType = 'auto';
    if (wasCapture) afterCapture();
    else setType('auto');
  }
  return { begin, end, afterCapture };
})();
