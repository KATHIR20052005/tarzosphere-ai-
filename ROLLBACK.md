# Rollback Procedure

## Netlify Instant Rollback (Fastest)

1. Open **Netlify Dashboard → Site → Deploys**.
2. Select the last known healthy **Published** deploy.
3. Click **Publish deploy** to immediately restore both the `dist/` storefront and matching `netlify/functions/*` bundle.

## GitHub Code Rollback

If a commit on `main` needs to be reverted:

```bash
git log --oneline -n 5
git revert <commit-sha>
git push origin main
```

GitHub Actions CI will re-run automatically and Netlify will deploy the reverted state.

## Payment Safety During Rollback

- Cash on Delivery (COD) operates independently of Razorpay functions and remains available if online checkout is temporarily unavailable.
- Never delete Firestore `orders` documents during rollback.
- If rolling back due to credential issues, verify `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `VITE_RAZORPAY_KEY_ID` in Netlify Environment Variables match the same mode (Test or Live), then trigger **Clear cache and deploy site**.
