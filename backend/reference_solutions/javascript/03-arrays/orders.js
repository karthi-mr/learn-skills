// Reference solution — Module 3: Order Analytics

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   totals.js   Order totals and spend
//   reports.js  Reports: top products, sorting, SKUs
//   status.js   Updating an order's status immutably

export { revenue, spendByCustomer } from './totals.js'
export { topProducts, sortByValue, allSkus } from './reports.js'
export { setStatus } from './status.js'
