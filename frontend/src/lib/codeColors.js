// Built-in data types get their own colour (--tk-builtin) in the code editors and in lesson code blocks, so `int`,
// `list`, `str` (Python), `string`, `number`, `Array`, `Map` (JavaScript/TypeScript) and `INTEGER`, `TEXT` (SQL)
// stand out from keywords, functions and your own names. One list per language, shared by both.

const PY = new Set([
  'int', 'float', 'complex', 'bool', 'str', 'bytes', 'bytearray', 'memoryview', 'list', 'tuple', 'range', 'dict', 'set', 'frozenset', 'object', 'type',
  // typing
  'Any', 'Optional', 'Union', 'List', 'Dict', 'Set', 'FrozenSet', 'Tuple', 'Callable', 'Iterable', 'Iterator', 'Generator', 'Sequence', 'Mapping',
  'MutableMapping', 'MutableSequence', 'Literal', 'TypedDict', 'NamedTuple', 'Protocol', 'TypeVar', 'Generic', 'Self', 'Final', 'ClassVar', 'Annotated',
  'Awaitable', 'Coroutine', 'AsyncIterator', 'DefaultDict', 'Deque', 'Counter', 'OrderedDict', 'NoReturn', 'Never', 'Text',
  // exceptions are types too
  'Exception', 'BaseException', 'ValueError', 'TypeError', 'KeyError', 'IndexError', 'AttributeError', 'NameError', 'ZeroDivisionError',
  'RuntimeError', 'NotImplementedError', 'StopIteration', 'FileNotFoundError', 'OSError', 'IOError', 'ImportError', 'ModuleNotFoundError',
  'AssertionError', 'LookupError', 'ArithmeticError', 'OverflowError', 'PermissionError', 'TimeoutError', 'UnicodeDecodeError', 'RecursionError',
])
const TS_PRIMITIVES = ['string', 'number', 'boolean', 'bigint', 'symbol', 'any', 'unknown', 'never', 'void', 'object', 'undefined', 'null']
const JS_CLASSES = [
  'String', 'Number', 'Boolean', 'BigInt', 'Symbol', 'Object', 'Array', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Date', 'RegExp',
  'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'Function', 'ArrayBuffer', 'Uint8Array', 'Int32Array', 'Float64Array',
  'URL', 'URLSearchParams', 'Headers', 'Request', 'Response', 'FormData', 'Blob', 'File', 'Iterable', 'Iterator', 'AsyncIterable',
]
const TS_UTILITY = ['Record', 'Partial', 'Required', 'Readonly', 'ReadonlyArray', 'Pick', 'Omit', 'Exclude', 'Extract', 'NonNullable', 'ReturnType',
  'Parameters', 'Awaited', 'InstanceType', 'ConstructorParameters', 'PromiseLike', 'ArrayLike', 'PropertyKey']
const JS = new Set(JS_CLASSES)
const TS = new Set([...TS_PRIMITIVES, ...JS_CLASSES, ...TS_UTILITY])
const SQL = new Set([
  'integer', 'int', 'int2', 'int4', 'int8', 'smallint', 'bigint', 'serial', 'smallserial', 'bigserial', 'numeric', 'decimal', 'real', 'float',
  'float4', 'float8', 'double', 'precision', 'money', 'text', 'varchar', 'char', 'character', 'varying', 'citext', 'bytea', 'boolean', 'bool',
  'date', 'time', 'timetz', 'timestamp', 'timestamptz', 'interval', 'uuid', 'json', 'jsonb', 'xml', 'inet', 'cidr', 'macaddr', 'tsvector',
  'tsquery', 'point', 'array', 'enum', 'oid', 'regclass',
])

/** Is `name` a built-in type in `lang` ('python', 'javascript', 'jsx', 'typescript', 'tsx', 'sql', 'postgresql')? */
export function isBuiltinType(lang, name) {
  switch (lang) {
    case 'python': case 'py': return PY.has(name)
    case 'javascript': case 'js': case 'jsx': return JS.has(name)
    case 'typescript': case 'ts': case 'tsx': return TS.has(name)
    case 'sql': case 'postgresql': case 'pgsql': return SQL.has(name.toLowerCase())
    default: return false
  }
}

// Prism (lesson code blocks): built-in types → `.token.builtin-type`; other built-ins (print, len, echo) → function colour
const PRISM_LANG = { python: 'python', py: 'python', javascript: 'javascript', js: 'javascript', jsx: 'jsx', typescript: 'typescript', ts: 'typescript', tsx: 'tsx', sql: 'sql' }
export function installPrismTypeColors(Prism) {
  if (Prism.__builtinTypes) return
  Prism.__builtinTypes = true
  Prism.hooks.add('wrap', (env) => {
    const lang = PRISM_LANG[env.language]
    const text = typeof env.content === 'string' ? env.content.replace(/<[^>]*>/g, '') : ''
    if (!lang || !text) return
    if (['builtin', 'class-name', 'keyword', 'known-class-name'].includes(env.type) && isBuiltinType(lang, text)) env.classes.push('builtin-type')
    else if (env.type === 'builtin' || (lang === 'python' && env.type === 'keyword' && (text === 'print' || text === 'exec'))) env.classes.push('builtin-fn')
  })
}
