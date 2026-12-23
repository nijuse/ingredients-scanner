// Type declarations for React Native globals
// These are available at runtime but TypeScript doesn't know about them

declare module '*.png' {
  const value: unknown;
  export default value;
}

declare module '*.jpg' {
  const value: unknown;
  export default value;
}

declare module '*.jpeg' {
  const value: unknown;
  export default value;
}

declare global {
  var AbortController: {
    new (): AbortController;
    prototype: AbortController;
  };
  var AbortSignal: {
    prototype: AbortSignal;
    abort(reason?: unknown): AbortSignal;
    timeout(milliseconds: number): AbortSignal;
  };
  var FormData: {
    new (): FormData;
    prototype: FormData;
  };
  var Blob: {
    new (blobParts?: BlobPart[], options?: BlobPropertyBag): Blob;
    prototype: Blob;
  };
  var ReadableStream: {
    new <R = unknown>(underlyingSource?: UnderlyingSource<R>, strategy?: QueuingStrategy<R>): ReadableStream<R>;
    prototype: ReadableStream<unknown>;
  };
  var WritableStream: {
    new <W = unknown>(underlyingSink?: UnderlyingSink<W>, strategy?: QueuingStrategy<W>): WritableStream<W>;
    prototype: WritableStream<unknown>;
  };
  var TransformStream: {
    new <R = unknown, W = unknown>(transformer?: Transformer<W, R>, writableStrategy?: QueuingStrategy<W>, readableStrategy?: QueuingStrategy<R>): TransformStream<R, W>;
    prototype: TransformStream<unknown, unknown>;
  };
}

export {};