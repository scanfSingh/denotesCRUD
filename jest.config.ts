import nextJest from "next/jest.js";

const createJestConfig = nextJest({ dir: "./" });

const config = {
  testEnvironment: "jsdom",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  testPathIgnorePatterns: ["<rootDir>/node_modules/", "<rootDir>/.next/", "<rootDir>/lib/security/__tests__/xssCorpus.ts", "<rootDir>/backend/", "<rootDir>/infra/"],
  modulePathIgnorePatterns: ["<rootDir>/backend/", "<rootDir>/infra/"],
  collectCoverageFrom: ["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "!**/*.d.ts"],
};

// sanitize-html depends on ESM-only htmlparser2 12 (and friends), nested under its own
// node_modules. next/jest ignores all of node_modules for transforms, so let those through.
const NESTED_ESM = "(sanitize-html/node_modules/)?(htmlparser2|dom-serializer|domelementtype|domhandler|domutils|entities)/";

export default async () => {
  const resolved = await createJestConfig(config)();
  return {
    ...resolved,
    transformIgnorePatterns: [
      // Replaces next/jest's blanket "/node_modules/(?!.pnpm)(?!(geist)/)" entry.
      `/node_modules/(?!.pnpm)(?!(geist)/)(?!${NESTED_ESM})`,
      ...(resolved.transformIgnorePatterns ?? []).filter((p: string) => !p.startsWith("/node_modules/(?!.pnpm)")),
    ],
  };
};
