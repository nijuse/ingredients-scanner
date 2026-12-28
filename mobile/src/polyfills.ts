// Polyfills for React Native - must be imported first, before any other imports

// React Native global object
const rnGlobal = globalThis as any;

// structuredClone polyfill
if (typeof rnGlobal.structuredClone !== 'function') {
  const { structuredClone } = require('@ungap/structured-clone');
  rnGlobal.structuredClone = structuredClone;
}

// TextDecoder / TextEncoder polyfill
if (typeof rnGlobal.TextDecoder === 'undefined') {
  const { TextDecoder, TextEncoder } = require('fast-text-encoding');
  rnGlobal.TextDecoder = TextDecoder;
  rnGlobal.TextEncoder = TextEncoder;
}

// fetch polyfill
if (typeof rnGlobal.fetch === 'undefined') {
  rnGlobal.fetch = fetch;
}

// AbortController / AbortSignal polyfill
if (typeof rnGlobal.AbortController === 'undefined') {
  rnGlobal.AbortController = AbortController;
}

if (typeof rnGlobal.AbortSignal === 'undefined') {
  rnGlobal.AbortSignal = AbortSignal;
}

// ReadableStream / WritableStream / TransformStream polyfill
if (typeof rnGlobal.ReadableStream === 'undefined') {
  const {
    ReadableStream,
    WritableStream,
    TransformStream,
  } = require('web-streams-polyfill');

  rnGlobal.ReadableStream = ReadableStream;
  rnGlobal.WritableStream = WritableStream;
  rnGlobal.TransformStream = TransformStream;
}

// Blob polyfill
if (typeof rnGlobal.Blob === 'undefined') {
  rnGlobal.Blob = Blob;
}

// FormData polyfill
if (typeof rnGlobal.FormData === 'undefined') {
  rnGlobal.FormData = FormData;
}

console.log('[Polyfills] Web API polyfills loaded for React Native');
