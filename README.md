# M14 Force booking site

Booking website for M14 Force Sdn Bhd: luxury car charter (Alphard / Vellfire) and bodyguard services.

- Single page: `index.html` (no build step).
- Data: the M14 Force Supabase project (tables `bk_*`, buckets `booking-photos` and `booking-receipts`). Only the publishable key is in this file; prices, bank details, Telegram settings and bookings live in the database.
- Payment: bank transfer to the company account, customer uploads the receipt, staff confirm in Admin.
- Admin: sign in with the clock-in system admin phone number and password.
