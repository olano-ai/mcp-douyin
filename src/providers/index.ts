import type { Config } from '../config.js';
import type { EventStore } from '../events/store.js';
import type { DouyinProvider } from '../types.js';
import { BrowserDouyinProvider } from './browser.js';
import { HybridDouyinProvider } from './hybrid.js';
import { OfficialDouyinProvider } from './official.js';

export function createProvider(config: Config, events: EventStore): DouyinProvider {
  const official = new OfficialDouyinProvider(config, events);
  const browser = new BrowserDouyinProvider(config, events);
  if (config.provider === 'official') return official;
  if (config.provider === 'browser') return browser;
  return new HybridDouyinProvider(official, browser);
}
