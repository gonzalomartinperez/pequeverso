import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

type Plugin = { postcss: true; (): { Once(root: unknown): void } };
// Next.js loads PostCSS plugins with require(): the module must hand back the creator function.
const plugin = createRequire(import.meta.url)("../../tools/postcss-assistant-source.ts") as Plugin;

function run(file: string, enabled: string | undefined): string[] {
  const previous = process.env.NEXT_PUBLIC_ASSISTANT_ENABLED;
  if (enabled === undefined) delete process.env.NEXT_PUBLIC_ASSISTANT_ENABLED;
  else process.env.NEXT_PUBLIC_ASSISTANT_ENABLED = enabled;
  try {
    const added: string[] = [];
    plugin().Once({
      source: { input: { file } },
      append: (node: { name: string; params: string }) =>
        added.push(`@${node.name} ${node.params}`),
    });
    return added;
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ASSISTANT_ENABLED;
    else process.env.NEXT_PUBLIC_ASSISTANT_ENABLED = previous;
  }
}

test("require() returns the PostCSS creator function", () => {
  assert.equal(typeof plugin, "function");
  assert.equal(plugin.postcss, true);
});

test("excludes the assistant sources from globals.css only while the assistant is compiled out", () => {
  const globals = "/repo/src/app/globals.css";
  assert.deepEqual(run(globals, "false"), [
    '@source not "../features/assistant"',
    '@source not "../shared/ui/tooltip.tsx"',
  ]);
  assert.equal(run(globals, undefined).length, 2);
  assert.deepEqual(run(globals, "true"), []);
  assert.deepEqual(run("/repo/src/shared/motion/motion.css", "false"), []);
});
