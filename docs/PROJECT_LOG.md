# Project Log (Handoff)

Last updated: 2026-03-17
Project: wechat-story-teller

## 1) Product Summary
- WeChat Mini Program for personalized Chinese bedtime stories.
- Flow: input child profile -> generate story (LLM) -> generate audio (TTS) -> save history.
- Monetization: single purchase and membership in app.

## 2) Current Tech Setup
- Frontend: native WeChat Mini Program (WXML/WXSS/JS).
- Backend: CloudBase cloud functions.
- Functions: `check_quota`, `save_history`, `generate_story`, `generate_audio`, `wechat_pay`.
- Cloud env in use: `cloud1-6glb4o7r4fe7cd56`.

## 3) Important Code Decisions Already Applied
- Monthly membership price changed from 39 RMB to 20 RMB.
- Frontend + backend price values synchronized (display + payment amount in fen).
- Core payment callback and quota handling bugs were fixed in prior iteration.
- Cloud function package.json files include `wx-server-sdk` dependency.

## 4) Known Operational Issues Seen During Debugging
- Error seen before: `Cannot find module 'wx-server-sdk'` (fixed by adding dependency and redeploying).
- Error seen before: invalid cloud env (fixed by selecting current env in `cloudfunctions` root menu).
- Sometimes user gets blocked by purchase gate due to no quota in `users` collection.

## 5) Data/Environment Notes
- `users` collection may be empty until `check_quota(login)` succeeds.
- `remainingQuota` in `app.js` is only a local default; real quota comes from DB.
- For development, ensure current user has quota in `users.remainingQuota`.

## 6) Next Recommended Steps
1. Verify all 5 cloud functions are deployed to the same env.
2. Verify env variables for `generate_story` and `generate_audio` are configured.
3. Ensure current user has test quota in `users`.
4. Run end-to-end generation test (story + audio + history).
5. Then re-check payment path.

## 7) Quick Validation Checklist
- App opens with no env errors.
- `check_quota(login)` returns openid.
- Story generation succeeds in Chinese.
- Audio generation returns playable URL.
- History record created in `stories`.

## 8) Caution
- Do not hardcode API keys in source files.
- Keep all cloud calls and console checks in the same CloudBase environment.
