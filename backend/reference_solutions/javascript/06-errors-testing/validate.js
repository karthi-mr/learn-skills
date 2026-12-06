// Reference solution — Module 6: Sign-up Validation

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   errors.js    Your error classes
//   signup.js    Validating a sign-up form
//   settings.js  Parsing settings safely

export { AppError, ValidationError } from './errors.js'
export { validateSignup, checkSignup } from './signup.js'
export { parseSettings } from './settings.js'
