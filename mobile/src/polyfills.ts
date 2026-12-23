// Polyfills for React Native - must be imported first, before any other imports
// This provides Web APIs that the `ai` package (v7) depends on

// structuredClone polyfill (required by AI SDK v7 for deep cloning)
if (typeof global.structuredClone !== 'function') {
  const { structuredClone } = require('@ungap/structured-clone');
  global.structuredClone = structuredClone;
}

// TextDecoder / TextEncoder polyfill using fast-text-encoding
if (typeof global.TextDecoder === 'undefined') {
  const { TextDecoder, TextEncoder } = require('fast-text-encoding');
  global.TextDecoder = TextDecoder;
  global.TextEncoder = TextEncoder;
}

// fetch polyfill (react-native has fetch globally, but ensure it's available)
if (typeof global.fetch === 'undefined') {
  // @ts-ignore - fetch is a global in RN
  global.fetch = fetch;
}

// AbortController / AbortSignal polyfill
if (typeof global.AbortController === 'undefined') {
  // @ts-ignore - AbortController is a global in RN 0.70+
  global.AbortController = AbortController;
}
if (typeof global.AbortSignal === 'undefined') {
  // @ts-ignore - AbortSignal is a global in RN 0.70+
  global.AbortSignal = AbortSignal;
}

// ReadableStream / WritableStream / TransformStream polyfill using web-streams-polyfill
if (typeof global.ReadableStream === 'undefined') {
  const { ReadableStream, WritableStream, TransformStream } = require('web-streams-polyfill');
  global.ReadableStream = ReadableStream;
  global.WritableStream = WritableStream;
  global.TransformStream = TransformStream;
}

// Blob polyfill (needed for file uploads)
if (typeof global.Blob === 'undefined') {
  // @ts-ignore - Blob is a global in RN 0.70+
  global.Blob = Blob;
}

// FormData polyfill
if (typeof global.FormData === 'undefined') {
  // @ts-ignore - FormData is a global in RN 0.70+
  global.FormData = FormData;
}

console.log('[Polyfills] Web API polyfills loaded for React Native');