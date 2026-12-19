# QÉLVÉRA — Fashion House & Online Boutique

A premium editorial storefront for an independent fashion label, paired with an Express/Supabase PostgreSQL commerce API and private Admin Studio.

## Included

### Storefront
- Responsive fashion-house homepage, collections, product showcase and designer portfolio presentation.
- Product search, product sorting (featured, price, name), shopping bag and wishlist presentation.
- Cart and wishlist selections persist in the current browser using local storage.
- Published products load from the API; editorial demo products are shown as a preview fallback until real products are published.
- Customer registration/login, checkout address form and My Orders view.
- Paytm Payment Gateway checkout with server-side signature verification (requires Paytm Payment Gateway keys).
- Cash on Delivery order creation (COD) with stock reservation.
- Customer coupon-code entry at checkout; discount eligibility and amount are validated on the server.
- Verified-buyer reviews: only customers with a delivered order can submit a product review.
- Return/exchange request API for delivered orders within the configured return window; customer requests are stored in PostgreSQL.
- Custom-design enquiries saved to Supabase PostgreSQL.

### Private Admin Studio (`/admin`)
- Admin-only sign-in; public customer accounts cannot access admin APIs.
- Overview counts for products, orders, enquiries and paid orders.
- Create categories; add, edit, publish and delete products.
- Upload JPG/PNG/WEBP product images to Cloudinary (max 5 MB).
- Review orders, update fulfilment status and add courier/AWB/tracking URL when marking an order shipped.
- Review custom-design enquiries and update their status.
- Create/delete promotional coupons and set percentage/fixed discounts, minimum order value and usage limits.
- Moderate customer reviews (publish/hide) and review return/exchange requests.

### Backend
- Supabase PostgreSQL persistence, password hashing, JWT authentication and admin role checks.
- Helmet, CORS, API rate limiting and server-side product price/stock validation.
- Paytm Payment Gateway order creation and payment signature verification.
- COD order flow and order status/tracking metadata.
- Product/category/collection/coupon APIs, customer coupon validation at checkout, verified-review endpoints and return/exchange request endpoints.

## Run locally

Requirements: Node.js LTS and npm.

1. Extract the ZIP and open the folder in VS Code.
2. Create `server/.env` by copying `server/.env.example`.
3. Add the Supabase PostgreSQL `DATABASE_URL` (server-side only) and a long random `JWT_SECRET` to `server/.env`. Apply `supabase/schema.sql` to the Supabase project before starting the API.
4. Install dependencies:
   ```bash
   npm install
   npm install --prefix server
   ```
5. Start the API and frontend in separate terminals:
   ```bash
   npm run dev --prefix server
   ```
   ```bash
   npm run dev
   ```
6. Open the Vite URL (normally `http://localhost:5173`). API health: `http://localhost:5000/api/health`.

Alternatively, after installing both sets of dependencies, run `npm run dev:all` from the root.

## Create the first administrator

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (at least 12 characters) in `server/.env`, then run:

```bash
npm run seed:admin --prefix server
```

Remove `ADMIN_PASSWORD` from the environment after the admin account is created. Open `/admin` and sign in. Never create admin accounts through public registration.

## Required integrations

- **Supabase PostgreSQL:** set `DATABASE_URL` to the Supabase Session Pooler connection string in the Render backend environment. Keep the database password private; never add it to Vercel.
- **Cloudinary:** set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` to enable admin image uploads.
- **Paytm Payment Gateway:** set `PAYTM_MID`, `PAYTM_MERCHANT_KEY`, `PAYTM_WEBSITE_NAME`, `PAYTM_ENV=staging`, and `API_PUBLIC_URL` for online payment testing. Use live keys only after Paytm Payment Gateway account/KYC approval and end-to-end testing.
- **COD:** no payment provider keys required; configure whether COD should be offered operationally before launch.

Never put Supabase database credentials, JWT secrets, `PAYTM_MERCHANT_KEY`, or Cloudinary API secret in frontend variables or GitHub.

## Deploy

### 1. Push the extracted project to a GitHub repository

Do not commit either `.env` file. Confirm `.gitignore` excludes `.env`, `.env.*` (while retaining `.env.example`) and `node_modules`.

### 2. Deploy the backend to Render

- Create a Render Web Service from the GitHub repository, or use the included `render.yaml` Blueprint.
- The service root directory is `QELVERA_Enhanced_Store/server`.
- Build command: `npm install`.
- Start command: `npm start`.
- Health check: `/api/health`.
- Add the backend environment variables manually: `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, and the required Cloudinary/Paytm settings. Set `CLIENT_URL` to the exact deployed Vercel frontend origin.
- Set `DATABASE_URL`, `JWT_SECRET`, Cloudinary credentials and Paytm Payment Gateway TEST keys as applicable.
- After the database schema has been applied and the backend is healthy, open the Render Shell and run `npm run seed:admin`; set `ADMIN_EMAIL` and `ADMIN_PASSWORD` temporarily, then remove `ADMIN_PASSWORD`.

### 3. Deploy the frontend to Vercel

- Import the same GitHub repository into Vercel.
- Framework preset: Vite; root directory: `.`; build command: `npm run build`; output directory: `dist`.
- Add environment variable `VITE_API_URL=https://YOUR-RENDER-SERVICE.onrender.com/api`.
- Deploy, then copy the Vercel production origin into Render's `CLIENT_URL` and redeploy the backend.

### 4. Verify before launch

- Visit `https://YOUR-RENDER-SERVICE.onrender.com/api/health`.
- Test customer registration/login, product listing, admin login, category/collection/coupon CRUD, product create/edit/delete, cart/wishlist, image upload, COD checkout, Paytm Payment Gateway TEST checkout, reviews, returns, and order status/tracking.
- Use real brand-owned product images, accurate sizing/stock, prices, contact information and policies before public launch.

## Production limitations — do not skip

This is an enhanced commerce starter, not an audited production commerce platform or a complete Nykaa-scale platform. A public deployment is not the same as being ready to accept real payments. Before launch, complete and test:
- Optional Paytm webhook handling, automatic refunds and refund reconciliation. The current integration verifies the Paytm callback signature and then confirms the final transaction status server-to-server through Paytm Transaction Status API; refunds still require the Paytm merchant dashboard/API.
- Shipping partner integration and live courier tracking (the current tracking fields are manually entered by the admin).
- Complete customer-facing return/exchange UI, pickup scheduling, refund automation and a legally reviewed return/refund policy. The API currently records requests and admin statuses only.
- Customer-facing coupon application at checkout (admin coupon API and pricing quote exist, but storefront checkout is not fully wired to them).
- Full product detail pages, size/colour selection UI and per-variant inventory (the data model has basic sizes/colours but does not yet maintain stock per variant).
- Shipping partner integration and live courier tracking (admin-entered tracking URL/AWB is manual tracking only).
- Transactional email/SMS/WhatsApp, newsletter persistence, privacy policy, terms, returns/shipping policies, GST/invoice requirements and customer support.
- Security review, payment failure/duplicate callback tests, stock concurrency tests, backups, monitoring, accessibility and mobile testing.

The return window defaults to 7 days; configure RETURN_WINDOW_DAYS in the backend environment. Coupon usage limits should be load-tested for concurrent orders.

Demo product cards and stock are preview content only. Replace them with brand-owned product data and photos before selling. Do not use placeholder contact details as real business details.


## Paytm Payment Gateway setup

QÉLVÉRA uses Paytm JS Checkout for online payments. Customers see the payment modes enabled for the merchant account (such as UPI, cards, net banking and Paytm Wallet, subject to Paytm merchant approval/configuration). Cash on Delivery remains available separately.

1. Create/activate a Paytm Payment Gateway merchant account and complete the required KYC.
2. For testing, add the staging MID and Merchant Key from the Paytm dashboard to `server/.env`; set `PAYTM_ENV=staging` and `PAYTM_WEBSITE_NAME=WEBSTAGING` if that is the website name issued for your staging MID.
3. Set `API_PUBLIC_URL` to the public HTTPS URL of the deployed backend. Paytm must be able to reach `/api/paytm/callback`. You may set `PAYTM_CALLBACK_URL` explicitly if Paytm gives you a specific callback URL.
4. Deploy and test the full payment flow with Paytm staging credentials. The backend verifies callback signatures and confirms the final result through Paytm's Transaction Status API before confirming an order.
5. Only after successful staging tests, switch to production MID/key, `PAYTM_ENV=production`, and the production website name supplied in the merchant dashboard. Never put the Merchant Key in frontend code or commit `.env` files.

The payment integration is code-ready for merchant configuration, but it is not live until Paytm activates the merchant account and the staging/production payment tests pass.
