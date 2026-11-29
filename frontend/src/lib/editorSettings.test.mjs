// Editor settings store:  node --test src/lib/editorSettings.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, FONTS, SIZE, areaOverrides, changeFontSize, cssVars, effectiveTabSize, fontHasLigatures, getEditorSettings, resetEditorSettings, setEditorSettings } from './editorSettings.js'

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

test('an area changes only itself; the global set reaches every area', () => {
  resetEditorSettings()
  changeFontSize(2, 'side')                                         // ⌘ + in the side panel (twice) …
  changeFontSize(2, 'side')
  assert.equal(getEditorSettings('side').fontSize, DEFAULTS.fontSize + 4)
  assert.equal(getEditorSettings('lessons').fontSize, DEFAULTS.fontSize, '… leaves the lesson code alone')
  assert.equal(getEditorSettings('playground').fontSize, DEFAULTS.fontSize)
  assert.equal(getEditorSettings().fontSize, DEFAULTS.fontSize)

  setEditorSettings({ wordWrap: true }, 'lessons')
  assert.ok(getEditorSettings('lessons').wordWrap && !getEditorSettings('side').wordWrap)

  setEditorSettings({ fontSize: 16 })                               // the global Editor button: every area follows …
  for (const a of ['side', 'playground', 'lessons']) assert.equal(getEditorSettings(a).fontSize, 16, a)
  assert.equal(areaOverrides('side').fontSize, undefined, "… because the side panel's own size was dropped")
  assert.ok(getEditorSettings('lessons').wordWrap, 'other area settings stay')

  setEditorSettings({ fontFamily: 'Fira Code' }, 'playground')
  resetEditorSettings('playground')                                 // an area's Reset: back to the global set
  assert.equal(getEditorSettings('playground').fontFamily, DEFAULTS.fontFamily)
  assert.ok(getEditorSettings('lessons').wordWrap, 'other areas keep their changes')
  resetEditorSettings()                                             // the global Reset: everything
  assert.deepEqual(areaOverrides('lessons'), {})
  assert.deepEqual(getEditorSettings('lessons'), DEFAULTS)
})

test('unknown settings and areas are ignored', () => {
  resetEditorSettings()
  setEditorSettings({ fontSize: 15, bogus: 1 }, 'nowhere')          // not an area → global
  assert.equal(getEditorSettings().fontSize, 15)
  assert.equal(getEditorSettings().bogus, undefined)
  assert.equal(cssVars({ ...DEFAULTS, fontSize: 15 })['--editor-size'], '15px')
  resetEditorSettings()
})
