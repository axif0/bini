export interface CartItem {
  productId: string;
  slug: string;
  nameBn: string;
  size: 'S' | 'M' | 'L' | 'XL' | 'XXL' | '3XL';
  qty: number;
  offerPrice: number;
  regularPrice: number;
  image: string;
}

const CART_KEY = 'bp_cart_v1';

export function getCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCart(items: CartItem[]): void {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent('bp:cart-updated', { detail: { items } }));
  } catch {}
}

export function addToCart(item: CartItem): void {
  const cart = getCart();
  const idx = cart.findIndex(
    (c) => c.productId === item.productId && c.size === item.size
  );
  if (idx >= 0) {
    cart[idx].qty = Math.min(10000, cart[idx].qty + item.qty);
  } else {
    cart.push(item);
  }
  saveCart(cart);
}

export function updateCartQty(index: number, delta: number): void {
  const cart = getCart();
  if (!cart[index]) return;
  const next = cart[index].qty + delta;
  if (next <= 0) {
    cart.splice(index, 1);
  } else {
    cart[index].qty = Math.min(10000, next);
  }
  saveCart(cart);
}

export function removeFromCart(index: number): void {
  const cart = getCart();
  cart.splice(index, 1);
  saveCart(cart);
}

export function clearCart(): void {
  saveCart([]);
}

export function getCartCount(): number {
  return getCart().reduce((sum, it) => sum + it.qty, 0);
}

