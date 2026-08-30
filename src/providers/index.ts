import type { Config } from "../config.js";
import type { DouyinProvider } from "../types.js";
import { BrowserDouyinProvider } from "./browser.js";
import { OfficialDouyinProvider } from "./official.js";

export function createProvider(config: Config): DouyinProvider {
  return config.provider === "browser"
    ? new BrowserDouyinProvider()
    : new OfficialDouyinProvider(config);
}
