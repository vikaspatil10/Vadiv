# Free Web Deployment: Cloudflare Pages + Render

Recommended free setup: GitHub for source, Render for the Express API, Cloudflare Pages for Angular, and MongoDB Atlas for persistent data. Deploy both app services from the same repository; they build independently.

## 1. Prepare the Project and GitHub

1. Make sure `backend/.env` is ignored and not staged. Do not commit Atlas credentials, JWT secrets, or local environment files.
2. Create an empty GitHub repository. From the project root, commit and push the project. If Git is already initialized, keep its existing history and remote rather than initializing it again.

```bash
git status --short
git add .
git status --short
git commit -m "Prepare web deployment"
git branch -M main
git remote add origin https://github.com/<your-account>/<your-repository>.git
git push -u origin main
```

If the repository already has an `origin`, skip `git remote add origin` and push to the existing remote. Before pushing, confirm `backend/.env` is not listed in staged files.

## 2. Prepare MongoDB Atlas

1. Keep using the existing Atlas cluster and `vadhiv` database; the data has already been copied there.
2. In Atlas **Database Access**, rotate the password shared in chat and use a dedicated database user with read/write access to `vadhiv`. URL-encode special characters in the password when putting it into a URI.
3. In Atlas **Network Access**, allow the backend to connect. Render free outbound addresses are not a stable single IP; if the Atlas plan requires an IP allowlist, `0.0.0.0/0` may be necessary. That permits connection attempts from any IP, so use a strong rotated password and least-privilege database user.
4. From **Connect > Drivers**, copy the Node.js connection URI and make sure its database path is `vadhiv`. Keep the URI private; enter it only into Render's backend environment.

## 3. Deploy the Backend on Render

1. In Render, choose **New > Web Service**, connect the repository, and select the branch to deploy.
2. Set **Root Directory** to `backend`.
3. Use **Build Command** `npm ci` and **Start Command** `npm start`.
4. Choose the **Free** instance type and set the health-check path to `/health`.
5. Add these environment variables in the service settings:

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DB_URI` | Atlas connection string for database `vadhiv` (use the rotated password) |
| `JWT_ACCESS_SECRET` | A new random secret of at least 32 characters |
| `JWT_REFRESH_SECRET` | A different new random secret of at least 32 characters |
| `ALLOWED_ORIGINS` | Temporarily `http://localhost:4200`; replace it after the frontend is deployed |

Generate each JWT secret locally without sharing it:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Run the command twice and put the two different values directly into Render. Render supplies `PORT` automatically. Do not set `DB_URI` to a local or Docker MongoDB address. Wait for the first deploy to finish and copy the backend URL, for example `https://your-backend.onrender.com`.

The API health check is `https://your-backend.onrender.com/health`. Its API routes are under `/api/v1`.

## 4. Deploy the Frontend on Cloudflare Pages

1. In Cloudflare, open **Workers & Pages > Create application > Pages > Connect to Git** and choose the same GitHub repository and branch.
2. Set **Root Directory** to `frontend`.
3. Set **Build command** to `npm ci && npm run build:prod` and **Build output directory** to `dist/restaurant-frontend`.
4. Add these build environment variables, replacing the example host with the Render backend URL:

| Key | Value |
|---|---|
| `API_URL` | `https://your-backend.onrender.com/api/v1` |
| `SOCKET_URL` | `https://your-backend.onrender.com` |

The production build writes these public endpoints to `assets/runtime-config.js`; do not put secrets in frontend variables. Copy the exact `https://...pages.dev` site origin for the CORS step below.

The `_redirects` file is copied to the output root automatically so Angular routes such as `/orders` work when refreshed. Copy the Cloudflare Pages production URL, such as `https://your-project.pages.dev`.

## 5. Finish CORS and Redeploy the Backend

1. In Render, open the backend service's environment settings.
2. Change `ALLOWED_ORIGINS` from the temporary value to the exact Cloudflare Pages origin, with no path or trailing slash, for example `https://your-project.pages.dev`.
3. Save the setting and redeploy the backend. If you use a custom domain later, add that exact origin too; multiple origins can be comma-separated.

## 6. Verify the Deployment

1. Open the backend `/health` URL and confirm it returns `{"status":"ok",...}`.
2. Open the frontend URL, sign in, and verify one read and one write operation.
3. Check Render backend logs for `MongoDB is running: connected to .../vadhiv`.
4. Test order updates and a second browser session to confirm Socket.IO works across the deployed origins.

## Free-Tier Limits

Render free web services sleep after 15 minutes without inbound traffic; waking can take about a minute. Their filesystem is ephemeral, so uploaded files are not durable across restarts or redeploys. The app's database remains in Atlas, but upload storage needs a separate persistent/object-storage service if uploaded images must survive. Render may also restart free services and applies monthly usage limits. This free setup is best for demos and low-traffic projects, not production-critical restaurant operations.

The free backend runs as a single instance. Redis is optional for this deployment; without a shared Redis service, real-time events work only within the running backend instance and queued/background work should not be relied on.

## Alternative Frontend Hosts

The backend can stay on Render while the Angular frontend is hosted elsewhere. Deploy the backend first, then use its URL in the frontend host's build variables. In every case, set the backend's `ALLOWED_ORIGINS` to the exact production frontend origin and redeploy the backend.

This repository uses Angular's browser builder, so the output directory is `dist/restaurant-frontend`; it is not `dist/<name>/browser`.

### Vercel

1. Import the repository and set the project root directory to `frontend`.
2. Set the build command to `npm run build:prod` and the output directory to `dist/restaurant-frontend`.
3. Add the same `API_URL` and `SOCKET_URL` build variables shown above.

The included `frontend/vercel.json` rewrites Angular routes to `index.html`. Set the Vercel production domain as the backend's `ALLOWED_ORIGINS` value.

### Netlify Drop

Build locally with the Render backend URLs set in the environment. In PowerShell, from the `frontend` directory:

```powershell
$env:API_URL = 'https://your-backend.onrender.com/api/v1'
$env:SOCKET_URL = 'https://your-backend.onrender.com'
npm.cmd run build:prod
```

Then drag the contents of `frontend/dist/restaurant-frontend` to Netlify Drop. The generated runtime config includes the API URLs, and the copied `_redirects` file handles Angular routes. Add the Netlify site origin to the backend's `ALLOWED_ORIGINS` setting.