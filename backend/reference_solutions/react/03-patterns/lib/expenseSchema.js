// Categories and the form's validation schema.
import { z } from 'zod'

export const CATEGORIES = ['food', 'transport', 'fun'];

export const expenseSchema = z.object({
  description: z.string().trim().min(2, 'Description is too short'),
  amount: z.coerce.number({ invalid_type_error: 'Amount must be a number' }).positive('Amount must be positive'),
  category: z.enum(CATEGORIES),
});
