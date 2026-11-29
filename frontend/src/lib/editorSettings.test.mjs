// Editor settings store:  node --test src/lib/editorSettings.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, FONTS, SIZE, changeFontSize, effectiveTabSize, fontHasLigatures, getEditorSettings, resetEditorSettings, setEditorSettings } from './editorSettings.js'

test('font size stays in range and resets', () => {
  resetEditorSettings()
  setEditorSettings({ fontSize: 99 })
  assert.equal(getEditorSettings().fontSize, SIZE.max)
  setEditorSettings({ fontSize: 2 })
  assert.equal(getEditorSettings().fontSize, SIZE.min)
  setEditorSettings({ fontSize: 14.3 })
  assert.equal(getEditorSettings().fontSize, 14.5)                  // half-pixel steps
  changeFontSize(1)
  assert.equal(getEditorSettings().fontSize, 15.5)
  changeFontSize(0)
  assert.equal(getEditorSettings().fontSize, DEFAULTS.fontSize)
})

test('other settings, tab size and fonts', () => {
  resetEditorSettings()
  setEditorSettings({ wordWrap: true, ligatures: false })
  assert.ok(getEditorSettings().wordWrap && !getEditorSettings().ligatures)
  resetEditorSettings()
  assert.deepEqual(getEditorSettings(), DEFAULTS)
  assert.equal(effectiveTabSize('auto', 4), 4)
  assert.equal(effectiveTabSize(2, 4), 2)
  assert.equal(effectiveTabSize('8', 2), 8)
  assert.ok(fontHasLigatures('Fira Code') && fontHasLigatures('JetBrains Mono') && !fontHasLigatures('Source Code Pro'))
  assert.ok(FONTS.every(([, stack]) => stack.length > 0))
})
