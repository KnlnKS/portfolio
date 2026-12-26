declare module "virtual:app" {
  export const url: string;
  export const load: () => Promise<typeof import("./hydrate.ts")>;
}

interface Navigator {
  readonly connection?: { readonly saveData: boolean };
}
