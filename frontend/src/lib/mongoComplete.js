// Completions for mongosh code (the MongoDB playground and ```mongo-run lesson blocks): methods after a dot,
// $operators, and the shell's own commands. A pure function, tested in Node (mongoComplete.test.mjs).

const COLLECTION = {
  insertOne: 'add one document', insertMany: 'add a list of documents', find: 'documents that match a filter',
  findOne: 'the first match, or null', updateOne: 'change the first match', updateMany: 'change every match',
  replaceOne: 'swap a whole document', deleteOne: 'delete the first match', deleteMany: 'delete every match',
  findOneAndUpdate: 'change one document and get it back', findOneAndDelete: 'delete one document and get it back',
  aggregate: 'run a pipeline of stages', countDocuments: 'count the matches', estimatedDocumentCount: 'a fast count of everything',
  distinct: 'the different values of a field', bulkWrite: 'many writes in one trip', createIndex: 'make an index',
  getIndexes: 'list the indexes', dropIndex: 'remove an index', drop: 'delete the collection', explain: 'how a query would run',
  watch: 'follow changes', stats: 'sizes and counts',
}
const CURSOR = {
  sort: '1 = ascending, -1 = descending', limit: 'at most n documents', skip: 'leave out the first n', toArray: 'all results as an array',
  forEach: 'run a function for each document', map: 'change each result', explain: 'how the query runs', hint: 'use this index', count: 'count the results',
}
const DATABASE = {
  createCollection: 'make a collection with options', getCollectionNames: 'list the collections', dropDatabase: 'delete the whole database',
  runCommand: 'send a database command', getCollection: 'a collection by name', getName: 'the current database', stats: 'sizes and counts',
  setProfilingLevel: 'record slow queries',
}
const OPERATORS = ('$eq $ne $gt $gte $lt $lte $in $nin $and $or $nor $not $exists $type $regex $options $expr $jsonSchema $all $elemMatch $size '
  + '$set $unset $inc $mul $min $max $rename $setOnInsert $currentDate $push $addToSet $pull $pop $each $slice $position $sort '
  + '$match $group $project $unwind $lookup $limit $skip $count $facet $bucket $bucketAuto $sortByCount $setWindowFields $graphLookup $merge '
  + '$out $unionWith $replaceRoot $replaceWith $sample $geoNear $sum $avg $first $last $cond $ifNull $switch $concat $toUpper $toLower $toString '
  + '$toInt $toDate $add $subtract $multiply $divide $round $filter $map $reduce $dateTrunc $dateToString $dateAdd $dateDiff $year $month '
  + '$dayOfWeek $rank $denseRank $documentNumber $shift $text $search $meta $near $nearSphere $geoWithin $geometry $maxDistance').split(' ')
const TOP = {
  db: 'the current database', ObjectId: 'a document id', ISODate: 'a date from text', Decimal128: 'an exact decimal number', NumberDecimal: 'an exact decimal number',
  print: 'show a value', printjson: 'show a document', EJSON: 'documents as text and back',
}
const LINE_START = { 'use ': 'switch to a database', 'show dbs': 'list the databases', 'show collections': 'list the collections' }

const options = (words, type) => Object.entries(words).map(([label, info]) => ({ label, detail: info, type }))

/** The completions at the end of `before` (the text up to the cursor): { from, options } or null. */
export function mongoComplete(before, explicit = false) {
  const operator = /\$\w*$/.exec(before)
  if (operator) return { from: operator.index, options: OPERATORS.map((label) => ({ label, type: 'keyword' })) }
  const member = /\.(\w*)$/.exec(before)
  if (member) {
    const from = before.length - member[1].length
    const target = before.slice(0, member.index)
    if (/\)\s*$/.test(target)) return { from, options: options(CURSOR, 'method') }
    if (/\bdb$/.test(target)) {
      const names = [...new Set([...before.matchAll(/\bdb\.([A-Za-z_]\w*)\./g)].map((m) => m[1]))]
      return { from, options: [...names.map((label) => ({ label, type: 'variable', detail: 'collection' })), ...options(DATABASE, 'method')] }
    }
    if (/\bdb\.\w+$/.test(target)) return { from, options: options(COLLECTION, 'method') }
    return null
  }
  const word = /[A-Za-z]\w*$/.exec(before)
  if (!word && !explicit) return null
  const from = word ? word.index : before.length
  const lineStart = /(^|\n)[ \t]*$/.test(before.slice(0, from))
  return { from, options: [...(lineStart ? options(LINE_START, 'keyword') : []), ...options(TOP, 'variable')] }
}
