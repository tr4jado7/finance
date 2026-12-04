import {
  Utensils, ShoppingCart, Bus, Fuel, Home, HeartPulse, GraduationCap, Repeat, ShoppingBag, Gamepad2, Plane, Receipt, PawPrint,
  Landmark, Tag, Briefcase, Laptop, TrendingUp, Undo2, Store, Car, Coffee, Gift, Music, Smartphone, Shirt, Baby, Dumbbell,
  Wrench, Zap, Wifi, Film, Book, Shield, Target, Bike, PiggyBank, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Category } from '../../shared/finance.ts';

export const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils, 'shopping-cart': ShoppingCart, bus: Bus, fuel: Fuel, home: Home, 'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap, repeat: Repeat, 'shopping-bag': ShoppingBag, 'gamepad-2': Gamepad2, plane: Plane,
  receipt: Receipt, 'paw-print': PawPrint, landmark: Landmark, tag: Tag, briefcase: Briefcase, laptop: Laptop,
  'trending-up': TrendingUp, 'undo-2': Undo2, store: Store, car: Car, coffee: Coffee, gift: Gift, music: Music,
  smartphone: Smartphone, shirt: Shirt, baby: Baby, dumbbell: Dumbbell, wrench: Wrench, zap: Zap, wifi: Wifi, film: Film,
  book: Book, shield: Shield, target: Target, bike: Bike, 'piggy-bank': PiggyBank, wallet: Wallet,
};
export const iconOf = (name?: string | null) => ICONS[name ?? ''] ?? Tag;

export function CategoryIcon({ category, size = 'md' }: { category?: Pick<Category, 'icon' | 'color'> | null; size?: 'sm' | 'md' }) {
  const Icon = iconOf(category?.icon);
  const color = category?.color ?? '#71717a';
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-xl ${size === 'sm' ? 'size-7' : 'size-9'}`} style={{ background: color + '1f', color }}>
      <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} />
    </span>
  );
}

export function IconPicker({ value, onChange, color }: { value: string; onChange: (v: string) => void; color: string }) {
  return (
    <div className="grid grid-cols-8 gap-1.5">
      {Object.entries(ICONS).map(([k, Icon]) => (
        <button key={k} type="button" aria-label={k} onClick={() => onChange(k)}
          className={`flex size-9 items-center justify-center rounded-lg border transition ${value === k ? 'border-transparent' : 'border-line text-muted hover:text-fg'}`}
          style={value === k ? { background: color + '26', color } : undefined}>
          <Icon className="size-4" />
        </button>
      ))}
    </div>
  );
}
