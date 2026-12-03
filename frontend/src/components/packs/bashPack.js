// The Bash editor's pack (see ../langPacks.js): the shell parser and the command / option docs.
import { StreamLanguage } from '@codemirror/language'
import { shell } from '@codemirror/legacy-modes/mode/shell'
export { bashCommandDoc, bashCommandNames, bashHover, bashOwnFunctions } from '../../lib/bashDocs'

export const shellLanguage = StreamLanguage.define(shell)
