export type PaymentMethod = 'cash' | 'card';
export interface CheckoutTicket {
  readonly product: number;
  readonly total: number;
  readonly method: PaymentMethod;
  readonly tender: number;
  readonly scanned: boolean;
  readonly change: number;
}
export const denominations = [1, 2, 5, 10, 20, 50, 100] as const;
export function createTicket(product: number, total: number, serial: number): CheckoutTicket {
  if (!Number.isSafeInteger(product) || product < 0 || !Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(serial) || serial < 0) throw new RangeError('Invalid checkout ticket');
  const method: PaymentMethod = serial % 2 === 0 ? 'cash' : 'card';
  const tender = method === 'cash' ? ([5, 10, 20, 50, 100, 200].find(n => n >= total) ?? Math.ceil(total / 100) * 100) : total;
  return { product, total, method, tender, scanned: false, change: 0 };
}
export function scanTicket(ticket: CheckoutTicket): CheckoutTicket {
  return ticket.scanned ? ticket : { ...ticket, scanned: true };
}
export function addChange(ticket: CheckoutTicket, amount: number): CheckoutTicket {
  if (!ticket.scanned || ticket.method !== 'cash' || !denominations.some(n => n === amount)) return ticket;
  if (ticket.change + amount > ticket.tender) return ticket;
  return { ...ticket, change: ticket.change + amount };
}
export function resetChange(ticket: CheckoutTicket): CheckoutTicket {
  return { ...ticket, change: 0 };
}
export function canComplete(ticket: CheckoutTicket): boolean {
  return ticket.scanned && (ticket.method === 'card' || ticket.change === ticket.tender - ticket.total);
}
