-- Add 'Fruits & Vegetables' to expenses category CHECK constraint and personal finance default categories
ALTER TABLE public.expenses
DROP CONSTRAINT IF EXISTS expenses_category_check;

ALTER TABLE public.expenses
ADD CONSTRAINT expenses_category_check CHECK (category IN (
  'Food and dining',
  'Groceries',
  'Fruits & Vegetables',
  'Transportation',
  'Shopping',
  'Accommodation',
  'Entertainment',
  'Utilities',
  'Travel',
  'Other'
));

INSERT INTO public.expense_categories (user_id, name, icon, is_default)
SELECT NULL, 'Fruits & Vegetables', 'apple', TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.expense_categories
  WHERE user_id IS NULL AND lower(trim(name)) = 'fruits & vegetables'
);
