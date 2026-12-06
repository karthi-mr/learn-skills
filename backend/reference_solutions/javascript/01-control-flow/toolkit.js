// Reference solution — Module 1: Text & Number Toolkit

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   fizzbuzz.js  FizzBuzz
//   strings.js   String helpers: slugs, title case, palindromes
//   parsing.js   Parsing quantities
//   money.js     Formatting money

export { fizzBuzz } from './fizzbuzz.js'
export { slugify, titleCase, isPalindrome } from './strings.js'
export { parseQuantity } from './parsing.js'
export { formatRupees } from './money.js'
