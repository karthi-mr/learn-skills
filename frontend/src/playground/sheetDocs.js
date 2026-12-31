// Every spreadsheet function: its signature (for the hint under the formula bar — the argument you're on is
// highlighted, one too many is an error) and what it does. [optional] arguments are in brackets; … repeats.
export const SHEET_DOCS = {
  ABS: ['ABS(number)', 'The number without its sign.'],
  AND: ['AND(test1, [test2], …)', 'TRUE when every test is TRUE.'],
  ARRAYFORMULA: ['ARRAYFORMULA(formula)', 'Google Sheets: makes a formula work on a whole range (formulas here already do).'],
  AVERAGE: ['AVERAGE(number1, [number2], …)', 'The average (arithmetic mean) of the numbers.'],
  AVERAGEIF: ['AVERAGEIF(range, criteria, [average_range])', 'The average of the cells that meet one condition.'],
  AVERAGEIFS: ['AVERAGEIFS(average_range, criteria_range1, criteria1, [criteria_range2, criteria2], …)', 'The average of the cells that meet every condition.'],
  BYCOL: ['BYCOL(array, lambda)', 'Applies a LAMBDA to each column and returns one value per column.'],
  BYROW: ['BYROW(array, lambda)', 'Applies a LAMBDA to each row and returns one value per row.'],
  CHAR: ['CHAR(number)', 'The character with this code: 10 is a line break, 160 a non-breaking space.'],
  CHOOSE: ['CHOOSE(index, value1, [value2], …)', 'The value at position `index` (1 = value1).'],
  CHOOSECOLS: ['CHOOSECOLS(array, col_num1, [col_num2], …)', 'The chosen columns of an array (negative numbers count from the end).'],
  CHOOSEROWS: ['CHOOSEROWS(array, row_num1, [row_num2], …)', 'The chosen rows of an array (negative numbers count from the end).'],
  CLEAN: ['CLEAN(text)', 'The text without non-printable characters.'],
  COLUMNS: ['COLUMNS(array)', 'How many columns the range or array has.'],
  CONCAT: ['CONCAT(text1, [text2], …)', 'Joins the texts (and ranges) into one.'],
  CONCATENATE: ['CONCATENATE(text1, [text2], …)', 'Joins the texts into one (the older CONCAT).'],
  CORREL: ['CORREL(range1, range2)', 'How closely two sets of numbers move together, from -1 to 1.'],
  COUNT: ['COUNT(value1, [value2], …)', 'How many of the values are numbers.'],
  COUNTA: ['COUNTA(value1, [value2], …)', 'How many cells are not empty.'],
  COUNTBLANK: ['COUNTBLANK(range)', 'How many cells in the range are empty.'],
  COUNTIF: ['COUNTIF(range, criteria)', 'How many cells meet a condition: ">10", "apple", "a*".'],
  COUNTIFS: ['COUNTIFS(criteria_range1, criteria1, [criteria_range2, criteria2], …)', 'How many rows meet every condition.'],
  DATE: ['DATE(year, month, day)', 'A date from its parts.'],
  DATEDIF: ['DATEDIF(start_date, end_date, unit)', 'The time between two dates in "Y" years, "M" months or "D" days.'],
  DAY: ['DAY(date)', 'The day of the month (1–31).'],
  DAYS: ['DAYS(end_date, start_date)', 'The number of days between two dates.'],
  DROP: ['DROP(array, rows, [columns])', 'The array without its first rows / columns (negative: the last ones).'],
  EDATE: ['EDATE(start_date, months)', 'The same day, `months` later (or earlier when negative).'],
  EOMONTH: ['EOMONTH(start_date, months)', 'The last day of the month, `months` away.'],
  FALSE: ['FALSE()', 'The logical value FALSE.'],
  FILTER: ['FILTER(array, include, [if_empty])', 'The rows (or columns) where `include` is TRUE.'],
  FIND: ['FIND(find_text, within_text, [start_num])', 'Where `find_text` starts in the text (case-sensitive), counting from 1.'],
  FORMULATEXT: ['FORMULATEXT(cell)', 'The formula of a cell, as text.'],
  FV: ['FV(rate, nper, pmt, [pv], [type])', 'The future value of an investment with regular payments and a fixed rate.'],
  HLOOKUP: ['HLOOKUP(lookup_value, table, row_index, [approximate])', 'Looks along the first row of a table and returns the value in row `row_index`.'],
  HSTACK: ['HSTACK(array1, [array2], …)', 'Places arrays side by side.'],
  IF: ['IF(test, value_if_true, [value_if_false])', 'One value when the test is TRUE, another when it is FALSE.'],
  IFERROR: ['IFERROR(value, value_if_error)', 'The value — or `value_if_error` when it is an error (#N/A, #DIV/0!…).'],
  IFNA: ['IFNA(value, value_if_na)', 'The value — or `value_if_na` when it is #N/A.'],
  IFS: ['IFS(test1, value1, [test2, value2], …)', 'The value of the first test that is TRUE.'],
  INDEX: ['INDEX(array, row, [column])', 'The value at a row and column of a range.'],
  INT: ['INT(number)', 'Rounds down to the nearest whole number.'],
  IRR: ['IRR(values)', 'The rate of return at which the cash flows have a net present value of 0.'],
  ISBLANK: ['ISBLANK(value)', 'TRUE when the cell is empty.'],
  ISERROR: ['ISERROR(value)', 'TRUE when the value is any error.'],
  ISFORMULA: ['ISFORMULA(cell)', 'TRUE when the cell contains a formula.'],
  ISNA: ['ISNA(value)', 'TRUE when the value is #N/A.'],
  ISNUMBER: ['ISNUMBER(value)', 'TRUE when the value is a number.'],
  ISTEXT: ['ISTEXT(value)', 'TRUE when the value is text.'],
  LAMBDA: ['LAMBDA([parameter1], …, calculation)', 'A function of your own: its parameters, then the calculation that uses them.'],
  LARGE: ['LARGE(array, k)', 'The k-th largest value.'],
  LEFT: ['LEFT(text, [num_chars])', 'The first characters of the text (1 by default).'],
  LEN: ['LEN(text)', 'The number of characters in the text.'],
  LET: ['LET(name1, value1, [name2, value2], …, calculation)', 'Names values so the calculation can use them (and computes each once).'],
  LOWER: ['LOWER(text)', 'The text in lower case.'],
  MAP: ['MAP(array1, [array2], …, lambda)', 'Applies a LAMBDA to each value and returns the results.'],
  MATCH: ['MATCH(lookup_value, lookup_array, [match_type: 0 exact])', 'The position of a value in a range (use 0 for an exact match).'],
  MAX: ['MAX(number1, [number2], …)', 'The largest number.'],
  MAXIFS: ['MAXIFS(max_range, criteria_range1, criteria1, [criteria_range2, criteria2], …)', 'The largest value among the rows that meet every condition.'],
  MEDIAN: ['MEDIAN(number1, [number2], …)', 'The middle number.'],
  MID: ['MID(text, start_num, num_chars)', 'Characters from the middle of the text, from position `start_num`.'],
  MIN: ['MIN(number1, [number2], …)', 'The smallest number.'],
  MINIFS: ['MINIFS(min_range, criteria_range1, criteria1, [criteria_range2, criteria2], …)', 'The smallest value among the rows that meet every condition.'],
  MOD: ['MOD(number, divisor)', 'The remainder after division.'],
  MONTH: ['MONTH(date)', 'The month (1–12).'],
  MROUND: ['MROUND(number, multiple)', 'Rounds to the nearest multiple.'],
  NA: ['NA()', 'The #N/A error ("no value available").'],
  NETWORKDAYS: ['NETWORKDAYS(start_date, end_date, [holidays])', 'The number of working days (Mon–Fri) between two dates, both included.'],
  NOT: ['NOT(logical)', 'TRUE becomes FALSE and FALSE becomes TRUE.'],
  NOW: ['NOW()', 'The current date and time.'],
  NPV: ['NPV(rate, value1, [value2], …)', 'The net present value of future cash flows at a discount rate.'],
  OR: ['OR(test1, [test2], …)', 'TRUE when at least one test is TRUE.'],
  'PERCENTILE.INC': ['PERCENTILE.INC(array, k)', 'The value below which a share k (0 to 1) of the numbers lies: 0.9 is the 90th percentile.'],
  PMT: ['PMT(rate, nper, pv, [fv], [type])', 'The payment per period of a loan with a fixed rate (negative: money you pay).'],
  POWER: ['POWER(number, power)', 'The number raised to a power.'],
  PRODUCT: ['PRODUCT(number1, [number2], …)', 'Multiplies the numbers.'],
  PROPER: ['PROPER(text)', 'Capitalises the first letter of each word.'],
  'QUARTILE.INC': ['QUARTILE.INC(array, quart)', 'A quartile: 0 smallest, 1 first quarter, 2 median, 3 third quarter, 4 largest.'],
  RANK: ['RANK(number, ref, [order: 0 highest first, 1 lowest first])', 'The older name of RANK.EQ.'],
  'RANK.EQ': ['RANK.EQ(number, ref, [order: 0 highest first, 1 lowest first])', 'The position of a number in a list; ties share the better rank.'],
  REPT: ['REPT(text, number_times)', 'The text repeated a number of times.'],
  RIGHT: ['RIGHT(text, [num_chars])', 'The last characters of the text (1 by default).'],
  ROUND: ['ROUND(number, digits)', 'Rounds to a number of decimal places (negative: to tens, hundreds…).'],
  ROUNDDOWN: ['ROUNDDOWN(number, digits)', 'Rounds towards zero.'],
  ROUNDUP: ['ROUNDUP(number, digits)', 'Rounds away from zero.'],
  ROWS: ['ROWS(array)', 'How many rows the range or array has.'],
  SEARCH: ['SEARCH(find_text, within_text, [start_num])', 'Where `find_text` starts in the text (ignores case, allows * and ?).'],
  SEQUENCE: ['SEQUENCE(rows, [columns], [start], [step])', 'An array of numbers in sequence: 1, 2, 3…'],
  SMALL: ['SMALL(array, k)', 'The k-th smallest value.'],
  SORT: ['SORT(array, [sort_index], [sort_order: 1 up, -1 down], [by_col])', 'The array sorted by one of its columns.'],
  SORTBY: ['SORTBY(array, by_array1, [sort_order1], [by_array2, sort_order2], …)', 'The array sorted by other ranges.'],
  SPLIT: ['SPLIT(text, delimiter, [split_by_each], [remove_empty_text])', 'Google Sheets: splits text into cells at the delimiter.'],
  SQRT: ['SQRT(number)', 'The square root.'],
  'STDEV.P': ['STDEV.P(number1, [number2], …)', 'The standard deviation of a whole population.'],
  'STDEV.S': ['STDEV.S(number1, [number2], …)', 'The standard deviation of a sample (the usual case).'],
  SUBSTITUTE: ['SUBSTITUTE(text, old_text, new_text, [instance_num])', 'Replaces `old_text` with `new_text` (every time, or only the n-th).'],
  SUM: ['SUM(number1, [number2], …)', 'Adds the numbers and ranges.'],
  SUMIF: ['SUMIF(range, criteria, [sum_range])', 'Adds the cells that meet one condition.'],
  SUMIFS: ['SUMIFS(sum_range, criteria_range1, criteria1, [criteria_range2, criteria2], …)', 'Adds the cells whose rows meet every condition.'],
  SUMPRODUCT: ['SUMPRODUCT(array1, [array2], …)', 'Multiplies the arrays item by item and adds the products.'],
  SWITCH: ['SWITCH(expression, value1, result1, [value2, result2], …, [default])', 'The result for the first value that equals the expression.'],
  TAKE: ['TAKE(array, rows, [columns])', 'The first rows / columns of an array (negative: the last ones).'],
  TEXT: ['TEXT(value, format_text)', 'Formats a number or date as text: "0.00", "#,##0", "yyyy-mm-dd".'],
  TEXTJOIN: ['TEXTJOIN(delimiter, ignore_empty, text1, [text2], …)', 'Joins texts with a delimiter between them.'],
  TEXTSPLIT: ['TEXTSPLIT(text, col_delimiter, [row_delimiter])', 'Splits text into columns (and rows) at the delimiters.'],
  TODAY: ['TODAY()', 'Today\'s date.'],
  TRANSPOSE: ['TRANSPOSE(array)', 'Rows become columns and columns become rows.'],
  TRIM: ['TRIM(text)', 'Removes extra spaces: leading, trailing and doubled.'],
  TRUE: ['TRUE()', 'The logical value TRUE.'],
  UNIQUE: ['UNIQUE(array, [by_col], [exactly_once])', 'The distinct rows of a range.'],
  UPPER: ['UPPER(text)', 'The text in upper case.'],
  VALUE: ['VALUE(text)', 'Turns text that looks like a number into a number.'],
  VLOOKUP: ['VLOOKUP(lookup_value, table, col_index, [approximate: FALSE for exact])', 'Looks down the first column of a table and returns the value in column `col_index`.'],
  VSTACK: ['VSTACK(array1, [array2], …)', 'Stacks arrays on top of each other.'],
  WEEKDAY: ['WEEKDAY(date, [return_type])', 'The day of the week: 1 (Sunday) to 7 (Saturday) by default.'],
  WORKDAY: ['WORKDAY(start_date, days, [holidays])', 'The date a number of working days away.'],
  XLOOKUP: ['XLOOKUP(lookup_value, lookup_array, return_array, [if_not_found], [match_mode: 0 exact, -1 next smaller, 1 next larger, 2 wildcard])', 'Finds a value in one range and returns the matching item from another.'],
  XMATCH: ['XMATCH(lookup_value, lookup_array, [match_mode], [search_mode])', 'The position of a value in a range (exact by default).'],
  YEAR: ['YEAR(date)', 'The year of a date.'],
}

const editDistance = (a, b) => {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/**
 * The first function in a formula that doesn't exist: =ROUDN(A1) → { name: 'ROUDN', near: 'ROUND' }, or null.
 * Names a LET or LAMBDA in the formula defines are not functions to look up.
 */
export function unknownFunction(formula, known) {
  if (!String(formula || '').startsWith('=')) return null
  const plain = formula.replace(/"(?:[^"]|"")*"/g, '""')
  const own = new Set()
  for (const m of plain.matchAll(/\b(?:LET|LAMBDA)\s*\(([^()]*)/gi)) for (const w of m[1].split(',')) if (/^\s*[A-Za-z_][\w.]*\s*$/.test(w)) own.add(w.trim().toUpperCase())
  for (const m of plain.matchAll(/(?<![\w.$])([A-Za-z_][\w.]*)\s*\(/g)) {
    const name = m[1].toUpperCase()
    if (known.has(name) || own.has(name)) continue
    let near = null
    let best = 3
    for (const k of known) { const d = editDistance(name, k); if (d < best) { best = d; near = k } }
    return { name, near }
  }
  return null
}
