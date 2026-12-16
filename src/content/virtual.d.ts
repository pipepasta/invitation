declare module 'virtual:invitation-content' {
  export const content: import('./schema').Content;
  export const deadline: Date;
  /** Where the seal image from the content file is served, under /assets/ with its content hash. */
  export const sealUrl: string;
}
