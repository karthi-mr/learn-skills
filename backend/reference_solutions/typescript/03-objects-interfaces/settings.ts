// Merging settings.
import type { Settings, SettingsOverrides } from './types'

export function mergeSettings(defaults: Settings, overrides: SettingsOverrides): Readonly<Settings> {
  return {
    theme: overrides.theme ?? defaults.theme,
    language: overrides.language ?? defaults.language,
    notifications: { ...defaults.notifications, ...overrides.notifications },
  };
}
