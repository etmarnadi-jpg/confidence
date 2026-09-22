// Minimal types for the one Node API used (available via nodejs_compat).
declare module "node:buffer" {
  export class Buffer extends Uint8Array {
    static from(data: ArrayBuffer | ArrayBufferLike, byteOffset?: number, length?: number): Buffer;
    static from(data: string, encoding: "base64" | "hex"): Buffer;
    toString(encoding: "base64" | "hex"): string;
  }
}
