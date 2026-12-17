
import React from 'react';
import { Animation, Booking, GroupBooking, AppSettings, AdminUser } from './types';

export const AppContext = React.createContext<{
  animations: Animation[];
  bookings: Booking[];
  groupBookings: GroupBooking[];
  settings: AppSettings;
  currentUser: AdminUser | null;
  setCurrentUser: (user: AdminUser | null) => void;
  saveAnimation: (animation: Animation) => Promise<void>;
  removeAnimation: (animationId: string) => Promise<void>;
  saveBooking: (booking: Booking, animatorName?: string, options?: { allowAnimatorConflict?: boolean }) => Promise<void>;
  removeBooking: (bookingId: string) => Promise<void>;
  saveGroupBooking: (groupBooking: GroupBooking) => Promise<void>;
  removeGroupBooking: (groupBookingId: string) => Promise<void>;
  updateSettings: (settings: Partial<AppSettings>) => Promise<void>;
  updateAnimationsOrder: (animations: Animation[]) => void;
  updateBookings: (bookings: Booking[]) => void;
}>({
  animations: [],
  bookings: [],
  groupBookings: [],
  settings: {} as AppSettings,
  currentUser: null,
  setCurrentUser: () => {},
  saveAnimation: async () => {},
  removeAnimation: async () => {},
  saveBooking: async () => {},
  removeBooking: async () => {},
  saveGroupBooking: async () => {},
  removeGroupBooking: async () => {},
  updateSettings: async () => {},
  updateAnimationsOrder: () => {},
  updateBookings: () => {},
});
