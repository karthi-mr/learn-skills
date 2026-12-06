// inventory.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   types.ts     Shared types and constants
//   orders.ts    Order status flow
//   products.ts  Products: dimensions, totals, grouping, descriptions

export { CATEGORIES, ORDER_STATUS } from './types'
export type { Category, Product, OrderStatus } from './types'
export { nextStatus } from './orders'
export { parseDimensions, totalValue, byCategory, describe } from './products'
