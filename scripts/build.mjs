// Builds extension/dist: the runtime (page), the bridge (isolated world) and the PlayCanvas catcher (page, document_start). --watch: dev, unminified.
import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");
const options = {
  entryPoints: {
    "runtime-nivel20": "src/entries/nivel20.ts",
    bridge: "src/entries/bridge.ts",
    playcanvas: "src/entries/playcanvas.ts",
  },
  outdir: "extension/dist",
  bundle: true,
  format: "iife",
  target: "chrome120",
  minify: !watch,
  sourcemap: watch ? "inline" : false,
  loader: { ".css": "text", ".png": "dataurl" },
  logLevel: "info",
};

if (watch) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
