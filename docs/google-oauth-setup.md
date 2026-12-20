# Google sign-in setup

LastBite uses Google Identity Services in the frontend and verifies the returned ID token in the NestJS backend. Google is the identity provider. Vercel hosts the frontend and is not an authentication provider.

## Google Cloud Console

1. Create or select a Google Cloud project and configure the OAuth consent screen.
2. Set the application name to `LastBite` and add the support email and requested scopes (`openid`, `email`, and `profile`).
3. Create an OAuth client ID with application type **Web application**.
4. Add these Authorized JavaScript origins:
   - `http://localhost:5173`
   - `http://127.0.0.1:5173`
   - `https://last-bite-delta.vercel.app`
   - Add any custom production domain used by the frontend.
5. This implementation uses the Google Identity Services JavaScript credential callback. It does not use a Google redirect URI. Keep any client secret in Google Cloud only and do not add it to LastBite.
6. While the consent screen is in Testing mode, add the Google accounts that need to test sign-in. Publish or complete Google's verification steps if required for the intended audience.

## Environment variables

Use the same OAuth **Client ID** in both places below.

- Frontend `.env.local`, Vercel Preview and Vercel Production: `VITE_GOOGLE_CLIENT_ID=<your-web-client-id>.apps.googleusercontent.com`
- Backend `backend/.env` and Render: `GOOGLE_CLIENT_ID=<the-same-web-client-id>.apps.googleusercontent.com`

The client ID is public configuration. The backend variable is used as the required token audience. Do not add the client secret to either app, and never place secrets in a `VITE_` variable.

After changing Vercel variables, redeploy the frontend. After changing Render variables, redeploy or restart the backend.

## Account behavior

- Google tokens are checked by the backend against Google's signing keys and the configured client ID. Only verified Google email addresses are accepted.
- A first-time Shopper account is created using the verified Google email.
- A first-time Shop Owner completes the existing shop details form, then the shop starts in pending verification status.
- An existing account can use Google only when its selected LastBite account role matches. Google sign-in never promotes an account to another role.
- The Google button and consent screen use LastBite branding. Since the frontend is hosted on Vercel, the browser origin or address bar can still show the Vercel domain until a custom domain is configured.
