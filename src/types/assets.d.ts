// CSS files imported as text (esbuild's "text" loader, scripts/build.mjs):
// the kit's styles go into the SDK's Shadow DOM roots (ui.ts).
declare module "*.css" {
  const css: string;
  export default css;
}

// Images imported as data: URLs (esbuild's "dataurl" loader, scripts/build.mjs).
declare module "*.png" {
  const url: string;
  export default url;
}
