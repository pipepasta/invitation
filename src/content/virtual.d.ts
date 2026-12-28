declare module 'virtual:invitation-content' {
  export const content: import('./schema').Content;
  export const deadline: Date;
  /** Where the seal image from the content file is served, under /assets/ with its content hash. */
  export const sealUrl: string;
  /** The couple's portraits, for the Worker to hand to invited guests only. The name holds the content hash. */
  export const portraits: readonly { name: string; type: string; base64: string }[];
}
