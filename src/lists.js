import { HttpError } from "./validate.js";

// Saves a new order. ids must be exactly the current list, or someone changed it in the meantime.
export async function saveOrder(query, table, currentIds, ids) {
  const same =
    Array.isArray(ids) &&
    ids.length === currentIds.length &&
    new Set(ids).size === ids.length &&
    ids.every((id) => currentIds.includes(id));
  if (!same) throw new HttpError(409, "The list changed while you were editing. Please refresh and try again.");
  for (const [index, id] of ids.entries()) {
    await query(`UPDATE ${table} SET position = $1 WHERE id = $2`, [index + 1, id]);
  }
}
