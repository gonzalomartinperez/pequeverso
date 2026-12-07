// PostCSS plugin (postcss.config.json): when the assistant is compiled out of the build
// (NEXT_PUBLIC_ASSISTANT_ENABLED is not "true", see config/next.ts), keep its sources and the
// tooltip only it uses out of Tailwind's scan, so their utilities do not ship in the shared
// stylesheet. With the assistant enabled nothing changes. Only src/app/globals.css is touched.
const EXCLUDED_WHEN_DISABLED = ["../features/assistant", "../shared/ui/tooltip.tsx"];

type Root = {
  source?: { input?: { file?: string } };
  append: (node: { name: string; params: string }) => void;
};

const plugin = () => ({
  postcssPlugin: "pv-assistant-source",
  Once(root: Root) {
    if (process.env.NEXT_PUBLIC_ASSISTANT_ENABLED === "true") return;
    if (!root.source?.input?.file?.replaceAll("\\", "/").endsWith("src/app/globals.css")) return;
    for (const path of EXCLUDED_WHEN_DISABLED)
      root.append({ name: "source", params: `not "${path}"` });
  },
});
plugin.postcss = true;

// Next requires the plugin: `module.exports` is the way an ES module hands require() a function.
export { plugin as "module.exports" };
