# MANFA3A
Customers request a faucet plumber, both sides negotiate the price, phone numbers are shown only after agreement.

Static app (GitHub Pages) + Supabase.

## Setup
1. Supabase > SQL Editor: run `supabase/schema.sql` once.
2. Supabase > Authentication > Sign In / Providers > Email: turn off "Confirm email" (for testing).
3. Put the publishable (anon) key in `config.js`. Never the service_role / secret key.

Map: Leaflet + OpenStreetMap. Run `supabase/chat.sql` after the schema. Not included yet: push notifications, password reset, phone verification (sign-in is phone + password, no SMS).
